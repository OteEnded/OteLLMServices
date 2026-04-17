/**
 * Smoke test: explicit memory save and personal recall routing.
 *
 * Verifies:
 * 1. Pattern detection functions correctly identify memory-relevant inputs.
 * 2. getMemoryHint returns the right hint string (or null) for each case.
 * 3. createRunAgent injects the per-turn hint into the messages that the
 *    provider receives, and the deterministic tool call is executed.
 *
 * No real DB or LLM is needed — all dependencies are mocked.
 */

import assert from 'node:assert/strict'
import {
  createRunAgent,
  isExplicitMemorySaveRequest,
  isPersonalRecallQuestion,
  getMemoryHint,
} from '../app/services/ai/agent-service.js'
import { SessionManager } from '../app/services/ai/session-manager.js'

let passed = 0
let failed = 0

function test(label, fn) {
  try {
    fn()
    console.log(`  ✓ ${label}`)
    passed++
  } catch (err) {
    console.error(`  ✗ ${label}`)
    console.error(`    ${err.message}`)
    failed++
  }
}

// ---------------------------------------------------------------------------
// 1. Pattern detection
// ---------------------------------------------------------------------------
console.log('\n── Pattern detection ──')

test('isExplicitMemorySaveRequest: "remember that my big brother name is Bob"', () => {
  assert.ok(isExplicitMemorySaveRequest('remember that my big brother name is Bob'))
})
test('isExplicitMemorySaveRequest: "please remember my favourite colour is blue"', () => {
  assert.ok(isExplicitMemorySaveRequest('please remember my favourite colour is blue'))
})
test('isExplicitMemorySaveRequest: "save that my cat is named Luna"', () => {
  assert.ok(isExplicitMemorySaveRequest('save that my cat is named Luna'))
})
test('isExplicitMemorySaveRequest: "note that I prefer dark mode"', () => {
  assert.ok(isExplicitMemorySaveRequest('note that I prefer dark mode'))
})
test('isExplicitMemorySaveRequest: false for plain chat "what is 2+2?"', () => {
  assert.ok(!isExplicitMemorySaveRequest('what is 2+2?'))
})
test('isExplicitMemorySaveRequest: false for web question "who is Bob Marley?"', () => {
  assert.ok(!isExplicitMemorySaveRequest('who is Bob Marley?'))
})

test('isPersonalRecallQuestion: "what\'s my big bro name?"', () => {
  assert.ok(isPersonalRecallQuestion("what's my big bro name?"))
})
test('isPersonalRecallQuestion: "do you remember my brother\'s name?"', () => {
  assert.ok(isPersonalRecallQuestion("do you remember my brother's name?"))
})
test('isPersonalRecallQuestion: "what is my favourite colour?"', () => {
  assert.ok(isPersonalRecallQuestion('what is my favourite colour?'))
})
test('isPersonalRecallQuestion: "what did I tell you about my cat?"', () => {
  assert.ok(isPersonalRecallQuestion('what did I tell you about my cat?'))
})
test('isPersonalRecallQuestion: false for "what is the capital of France?"', () => {
  assert.ok(!isPersonalRecallQuestion('what is the capital of France?'))
})
test('isPersonalRecallQuestion: false for plain chat "hello"', () => {
  assert.ok(!isPersonalRecallQuestion('hello'))
})

// ---------------------------------------------------------------------------
// 2. getMemoryHint
// ---------------------------------------------------------------------------
console.log('\n── getMemoryHint ──')

test('returns save hint for explicit save request', () => {
  const hint = getMemoryHint('remember that my big brother name is Bob')
  assert.ok(hint && hint.includes('upsert_memory_fact'), `Expected upsert_memory_fact in hint, got: ${hint}`)
})
test('returns recall hint for personal recall question', () => {
  const hint = getMemoryHint("what's my big bro name?")
  assert.ok(hint && hint.includes('search_memory'), `Expected search_memory in hint, got: ${hint}`)
})
test('returns null for neutral input', () => {
  assert.equal(getMemoryHint('what is the weather today?'), null)
})

// ---------------------------------------------------------------------------
// 3. createRunAgent — hint injection and tool routing
// ---------------------------------------------------------------------------
console.log('\n── Agent routing (mocked provider + tools) ──')

function makeMockDeps({ providerResponses, onToolCall }) {
  let callIndex = 0

  return {
    readConfig: () => ({ aiService: {}, sessionPolicy: {} }),
    getActiveProviderName: () => 'mock',
    getProviderConfig: () => ({ kind: 'openai-compatible', model: 'mock-model' }),
    callProvider: async (_providerName, _config, messages, _tools) => {
      const response = providerResponses[callIndex++]
      if (!response) throw new Error('Unexpected provider call')
      // Capture messages for inspection
      response._capturedMessages = messages
      return response
    },
    executeTool: async (name, args) => {
      if (onToolCall) onToolCall(name, args)
      return { ok: true, name, args }
    },
    formatToolResultMessage: (_config, call, name, result) => ({
      role: 'tool',
      tool_call_id: call.id || 'mock-id',
      name,
      content: JSON.stringify(result),
    }),
    SessionManager,
    summarizeRemovedMessages: async () => null,
    tools: [],
  }
}

// Test A: explicit memory save → hint injected → upsert_memory_fact executed
await (async () => {
  const calledTools = []
  const providerResponses = [
    // Turn 1: provider requests upsert_memory_fact
    {
      role: 'assistant',
      content: null,
      tool_calls: [{
        id: 'call-1',
        function: { name: 'upsert_memory_fact', arguments: { subject: 'user', attribute: 'big_brother_name', value: 'Bob' } },
      }],
    },
    // Turn 2: provider returns final text after tool result
    { role: 'assistant', content: 'Done, I have remembered that your big brother name is Bob.' },
  ]

  const deps = makeMockDeps({ providerResponses, onToolCall: (name) => calledTools.push(name) })
  const runAgent = createRunAgent(deps)

  const result = await runAgent('remember that my big brother name is Bob', {})

  test('save: provider first call includes memory save hint', () => {
    const firstCallMessages = providerResponses[0]._capturedMessages
    const systemMessages = firstCallMessages.filter((m) => m.role === 'system')
    const hasHint = systemMessages.some((m) => m.content.includes('upsert_memory_fact'))
    assert.ok(hasHint, 'Expected memory-save hint in system messages on first provider call')
  })

  test('save: upsert_memory_fact tool was executed', () => {
    assert.ok(calledTools.includes('upsert_memory_fact'), `Expected upsert_memory_fact, got: ${calledTools.join(', ')}`)
  })

  test('save: agent returns a final reply', () => {
    assert.ok(result.content && result.content.length > 0, 'Expected non-empty reply')
  })
})()

// Test B: personal recall question → recall hint injected → search_memory executed
await (async () => {
  const calledTools = []
  const providerResponses = [
    // Turn 1: provider requests search_memory
    {
      role: 'assistant',
      content: null,
      tool_calls: [{
        id: 'call-2',
        function: { name: 'search_memory', arguments: { query: 'big brother name' } },
      }],
    },
    // Turn 2: provider returns final answer
    { role: 'assistant', content: 'Your big brother name is Bob.' },
  ]

  const deps = makeMockDeps({ providerResponses, onToolCall: (name) => calledTools.push(name) })
  const runAgent = createRunAgent(deps)

  const result = await runAgent("what's my big bro name?", {})

  test('recall: provider first call includes memory recall hint', () => {
    const firstCallMessages = providerResponses[0]._capturedMessages
    const systemMessages = firstCallMessages.filter((m) => m.role === 'system')
    const hasHint = systemMessages.some((m) => m.content.includes('search_memory'))
    assert.ok(hasHint, 'Expected memory-recall hint in system messages on first provider call')
  })

  test('recall: search_memory tool was executed', () => {
    assert.ok(calledTools.includes('search_memory'), `Expected search_memory, got: ${calledTools.join(', ')}`)
  })

  test('recall: agent returns a final reply', () => {
    assert.ok(result.content && result.content.length > 0, 'Expected non-empty reply')
  })
})()

// Test C: neutral input → no hint injected
await (async () => {
  const providerResponses = [
    { role: 'assistant', content: 'The capital of France is Paris.' },
  ]

  const deps = makeMockDeps({ providerResponses, onToolCall: () => {} })
  const runAgent = createRunAgent(deps)

  await runAgent('what is the capital of France?', {})

  test('neutral: no memory hint injected for plain question', () => {
    const firstCallMessages = providerResponses[0]._capturedMessages
    const systemMessages = firstCallMessages.filter((m) => m.role === 'system')
    const hasMemoryHint = systemMessages.some(
      (m) => m.content.includes('INSTRUCTION FOR THIS TURN'),
    )
    assert.ok(!hasMemoryHint, 'Expected no memory hint for neutral input')
  })
})()

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
console.log(`\n${passed + failed} tests: ${passed} passed, ${failed} failed`)
if (failed > 0) {
  console.error('SMOKE_MEMORY_ROUTING: FAILED')
  process.exit(1)
} else {
  console.log('SMOKE_MEMORY_ROUTING: ALL_PASSED')
}
