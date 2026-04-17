import { getActiveProviderName, getProviderConfig, readConfig } from './config-store.js'
import { callProvider, formatToolResultMessage } from './providers.js'
import { SessionManager, buildSystemPrompt } from './session-manager.js'
import { executeTool, tools } from './tools.js'

export function buildMessages(userInput) {
  return [buildSystemPrompt(), { role: 'user', content: userInput }]
}

export function emitStatus(onStatus, event) {
  if (typeof onStatus === 'function') {
    onStatus({ at: new Date().toISOString(), ...event })
  }
}

export function getSessionPolicy(config) {
  const sessionPolicy = config.sessionPolicy || {}

  return {
    maxRecentMessages: sessionPolicy.maxRecentMessages || 20,
    maxToolTraceEntries: sessionPolicy.maxToolTraceEntries || 100,
    maxToolCalls: sessionPolicy.maxToolCalls || config.maxToolCalls || 5,
  }
}

export function isExplicitMemorySaveRequest(userInput) {
  return /\b(remember that|please remember|save that|store that|keep that in mind|note that|make a note|don't forget|dont forget)\b/i.test(userInput)
}

export function isPersonalRecallQuestion(userInput) {
  return /\b(what(?:'s| is| was| were) my|what's my|do you remember|what did I (?:tell|say|mention|share)|what have I (?:told|said|mentioned)|recall my|look up my|tell me my)\b/i.test(userInput)
}

export function getMemoryHint(userInput) {
  if (isExplicitMemorySaveRequest(userInput)) {
    return 'INSTRUCTION FOR THIS TURN: The user is explicitly asking you to remember something. You MUST call upsert_memory_fact (for a subject-attribute fact such as a person name, relationship, or profile attribute) or set_memory (for a free-form note) as your first tool call. Do not skip this step or acknowledge the request in text only.'
  }
  if (isPersonalRecallQuestion(userInput)) {
    return 'INSTRUCTION FOR THIS TURN: The user is asking about something personal or previously shared. You MUST call search_memory or get_memory_facts as your first tool call before attempting search_web or answering from general knowledge.'
  }
  return null
}

function userAskedForLinksOnly(userInput) {
  return /\b(title only|url only|urls only|link only|links only|top result only|top result title|top result url|just the link|just the url|search results only)\b/i.test(
    userInput,
  )
}

function userNeedsPageDetails(userInput) {
  return /\b(use the page|page contents|from the page|according to|what does|what kinds|tell me|summarize|explain|details|documentation|docs|reference|article|guide)\b/i.test(
    userInput,
  )
}

function safeParseToolArgs(args) {
  if (typeof args === 'string') {
    try {
      return JSON.parse(args)
    } catch {
      return args
    }
  }

  return args || {}
}

function normalizeComparableArgs(args) {
  const parsed = safeParseToolArgs(args)

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return parsed
  }

  return Object.keys(parsed)
    .sort()
    .reduce((accumulator, key) => {
      accumulator[key] = parsed[key]
      return accumulator
    }, {})
}

function getCachedToolTraceEntry(sessionManager, name, args) {
  const entries = sessionManager.getToolTrace().slice().reverse()
  const normalizedArgs = normalizeComparableArgs(args)

  if (name === 'fetch_url_content' && normalizedArgs?.url) {
    return (
      entries.find((entry) => {
        if (entry.name !== 'fetch_url_content' || !entry.succeeded) {
          return false
        }

        const previousArgs = normalizeComparableArgs(entry.args)
        return previousArgs?.url === normalizedArgs.url
      }) || null
    )
  }

  return (
    entries.find((entry) => {
      if (entry.name !== name || !entry.succeeded) {
        return false
      }

      return JSON.stringify(normalizeComparableArgs(entry.args)) === JSON.stringify(normalizedArgs)
    }) || null
  )
}

function getLatestSuccessfulToolEntry(sessionManager, name) {
  return (
    sessionManager
      .getToolTrace()
      .slice()
      .reverse()
      .find((entry) => entry.name === name && entry.succeeded) || null
  )
}

async function maybeEnrichSearchResultWithPageContent({
  userInput,
  toolName,
  result,
  succeeded,
  executeToolImpl,
  sessionManager,
  providerName,
  model,
  onStatus,
}) {
  if (!succeeded || toolName !== 'search_web' || userAskedForLinksOnly(userInput)) {
    return result
  }

  const topResultUrl = result?.results?.[0]?.url
  if (!topResultUrl) {
    return result
  }

  const shouldAutoFetch = userNeedsPageDetails(userInput)
  if (!shouldAutoFetch) {
    return result
  }

  emitStatus(onStatus, {
    phase: 'tool_execution',
    providerName,
    model,
    toolName: 'fetch_url_content',
    automatic: true,
  })

  let fetchedResult
  let fetchSucceeded = true

  try {
    fetchedResult = await executeToolImpl('fetch_url_content', {
      url: topResultUrl,
      maxChars: 6000,
    })
  } catch (error) {
    fetchedResult = `ERROR: ${error.message}`
    fetchSucceeded = false
  }

  sessionManager.addToolTrace({
    providerName,
    model,
    name: 'fetch_url_content',
    args: { url: topResultUrl, maxChars: 6000 },
    result: fetchedResult,
    succeeded: fetchSucceeded,
    automatic: true,
  })

  emitStatus(onStatus, {
    phase: 'tool_recorded',
    providerName,
    model,
    toolName: 'fetch_url_content',
    succeeded: fetchSucceeded,
    automatic: true,
  })

  if (!fetchSucceeded) {
    return result
  }

  return {
    ...result,
    autoFetchedTopResult: {
      url: topResultUrl,
      content: fetchedResult,
    },
  }
}

function formatMessageForSummary(message) {
  if (message.tool_calls && message.tool_calls.length > 0) {
    const calls = message.tool_calls
      .map((call) => `${call.function.name}(${JSON.stringify(call.function.arguments)})`)
      .join(', ')
    return `${message.role}: tool_calls ${calls}`
  }

  if (message.role === 'tool') {
    const toolName = message.tool_name || message.name || 'unknown'
    return `tool ${toolName}: ${message.content}`
  }

  if (message.content) {
    return `${message.role}: ${message.content}`
  }

  return `${message.role}: [no content]`
}

function buildFallbackSummary(previousSummary, removedMessages, toolTrace) {
  const lines = []

  if (previousSummary) {
    lines.push(`Previous summary: ${previousSummary}`)
  }

  const messageLines = removedMessages.map(formatMessageForSummary).filter(Boolean)
  if (messageLines.length > 0) {
    lines.push('Recent trimmed conversation:')
    lines.push(...messageLines.slice(-8))
  }

  const traceLines = toolTrace.slice(-5).map((entry) => {
    const result = typeof entry.result === 'string' ? entry.result : JSON.stringify(entry.result)
    return `Tool ${entry.name} -> ${result}`
  })

  if (traceLines.length > 0) {
    lines.push('Recent tool trace:')
    lines.push(...traceLines)
  }

  return lines.join('\n').slice(0, 2000)
}

export async function summarizeRemovedMessages({
  callProviderImpl,
  providerName,
  providerConfig,
  previousSummary,
  removedMessages,
  toolTrace,
}) {
  const summaryMessages = [
    {
      role: 'system',
      content: [
        'You compress conversation history for a tool-using assistant.',
        'Keep only durable context: user intent, important facts, decisions, and tool outcomes.',
        'Be concise and factual.',
        'Do not mention hidden prompts.',
        'Return summary text only.',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        `Previous summary:\n${previousSummary || '(none)'}`,
        `Messages to compress:\n${removedMessages.map(formatMessageForSummary).join('\n') || '(none)'}`,
        `Tool trace:\n${toolTrace
          .slice(-10)
          .map((entry) => {
            const result = typeof entry.result === 'string' ? entry.result : JSON.stringify(entry.result)
            return `${entry.name}(${JSON.stringify(entry.args)}) => ${result}`
          })
          .join('\n') || '(none)'}`,
      ].join('\n\n'),
    },
  ]

  try {
    const summaryMessage = await callProviderImpl(providerName, providerConfig, summaryMessages, [])
    return summaryMessage.content?.trim() || previousSummary || null
  } catch {
    return buildFallbackSummary(previousSummary, removedMessages, toolTrace)
  }
}

export async function maybeSummarizeSession({
  sessionManager,
  callProviderImpl,
  providerName,
  providerConfig,
  summarizeRemovedMessagesImpl,
  onStatus,
}) {
  const removedMessages = sessionManager.trim()

  if (removedMessages.length === 0) {
    emitStatus(onStatus, {
      phase: 'memory_trim_skipped',
      providerName,
      model: providerConfig.model,
    })
    return []
  }

  emitStatus(onStatus, {
    phase: 'memory_summarizing',
    providerName,
    model: providerConfig.model,
    removedCount: removedMessages.length,
  })

  const summary = await summarizeRemovedMessagesImpl({
    callProviderImpl,
    providerName,
    providerConfig,
    previousSummary: sessionManager.summary,
    removedMessages,
    toolTrace: sessionManager.getToolTrace(),
  })

  sessionManager.setSummary(summary)
  emitStatus(onStatus, {
    phase: 'memory_summarized',
    providerName,
    model: providerConfig.model,
    removedCount: removedMessages.length,
  })
  return removedMessages
}

export function createRunAgent(dependencies = {}) {
  const readConfigImpl = dependencies.readConfig || readConfig
  const getActiveProviderNameImpl = dependencies.getActiveProviderName || getActiveProviderName
  const getProviderConfigImpl = dependencies.getProviderConfig || getProviderConfig
  const callProviderImpl = dependencies.callProvider || callProvider
  const executeToolImpl = dependencies.executeTool || executeTool
  const formatToolResultMessageImpl = dependencies.formatToolResultMessage || formatToolResultMessage
  const SessionManagerImpl = dependencies.SessionManager || SessionManager
  const summarizeRemovedMessagesImpl = dependencies.summarizeRemovedMessages || summarizeRemovedMessages
  const toolsImpl = dependencies.tools || tools

  return async function runAgent(userInput, options = {}) {
    const config = readConfigImpl()
    const sessionPolicy = getSessionPolicy(config)
    const providerName = options.providerName || getActiveProviderNameImpl(config)
    const providerConfig = {
      ...getProviderConfigImpl(providerName, config),
      ...(options.model ? { model: options.model } : {}),
    }
    const sessionManager =
      options.sessionManager ||
      new SessionManagerImpl({
        policy: sessionPolicy,
        systemPrompt: buildSystemPrompt(),
      })
    const onStatus = options.onStatus
    const toolContext = options.toolContext || {}
    const maxToolCalls = sessionPolicy.maxToolCalls
    let toolCallCount = 0
    const turnToolCounts = {}

    sessionManager.add('user', userInput)
    emitStatus(onStatus, {
      phase: 'session_updated',
      providerName,
      model: providerConfig.model,
      recentMessages: sessionManager.recent.length,
    })

    const memoryHint = getMemoryHint(userInput)

    while (true) {
      const messages = sessionManager.buildMessages()
      if (memoryHint) {
        // Ephemeral per-turn hint: inserted after main system prompt, not stored in session.
        messages.splice(1, 0, { role: 'system', content: memoryHint })
      }
      emitStatus(onStatus, {
        phase: 'provider_request',
        providerName,
        model: providerConfig.model,
        messageCount: messages.length,
      })

      const msg = await callProviderImpl(providerName, providerConfig, messages, toolsImpl)
      emitStatus(onStatus, {
        phase: 'provider_response',
        providerName,
        model: providerConfig.model,
        hasToolCalls: Boolean(msg.tool_calls && msg.tool_calls.length > 0),
      })

      if (msg.tool_calls && msg.tool_calls.length > 0) {
        sessionManager.addRaw(msg)

        for (const call of msg.tool_calls) {
          const name = call.function.name
          const args = call.function.arguments
          emitStatus(onStatus, {
            phase: 'tool_execution',
            providerName,
            model: providerConfig.model,
            toolName: name,
          })

          let result
          let succeeded = true
          let cached = false

          turnToolCounts[name] = (turnToolCounts[name] || 0) + 1

          if (!cached && userNeedsPageDetails(userInput) && name === 'search_web' && turnToolCounts[name] > 1) {
            const previousSearch = getLatestSuccessfulToolEntry(sessionManager, 'search_web')
            if (previousSearch) {
              result = previousSearch.result
              succeeded = true
              cached = true
            }
          }

          if (!cached && userNeedsPageDetails(userInput) && name === 'fetch_url_content' && turnToolCounts[name] > 1) {
            const previousFetch = getLatestSuccessfulToolEntry(sessionManager, 'fetch_url_content')
            if (previousFetch) {
              result = previousFetch.result
              succeeded = true
              cached = true
            }
          }

          const cachedEntry = getCachedToolTraceEntry(sessionManager, name, args)
          if (cachedEntry) {
            result = cachedEntry.result
            succeeded = cachedEntry.succeeded
            cached = true
            emitStatus(onStatus, {
              phase: 'tool_cache_hit',
              providerName,
              model: providerConfig.model,
              toolName: name,
              cached,
            })
          }

          if (!cached) {
            if (toolCallCount++ >= maxToolCalls) {
              throw new Error('Too many tool calls')
            }

            try {
              result = await executeToolImpl(name, args, toolContext)
            } catch (error) {
              result = `ERROR: ${error.message}`
              succeeded = false
            }
          }

          if (!cached) {
            result = await maybeEnrichSearchResultWithPageContent({
              userInput,
              toolName: name,
              result,
              succeeded,
              executeToolImpl,
              sessionManager,
              providerName,
              model: providerConfig.model,
              onStatus,
            })
          }

          sessionManager.addToolTrace({
            providerName,
            model: providerConfig.model,
            name,
            args,
            result,
            succeeded,
            cached,
          })

          sessionManager.addRaw(formatToolResultMessageImpl(providerConfig, call, name, result))
          emitStatus(onStatus, {
            phase: 'tool_recorded',
            providerName,
            model: providerConfig.model,
            toolName: name,
            succeeded,
          })
        }

        continue
      }

      sessionManager.addRaw(msg)
      emitStatus(onStatus, {
        phase: 'final_response_received',
        providerName,
        model: providerConfig.model,
      })
      emitStatus(onStatus, {
        phase: 'memory_trim_check',
        providerName,
        model: providerConfig.model,
        recentMessages: sessionManager.recent.length,
      })
      await maybeSummarizeSession({
        sessionManager,
        callProviderImpl,
        providerName,
        providerConfig,
        summarizeRemovedMessagesImpl,
        onStatus,
      })
      emitStatus(onStatus, {
        phase: 'completed',
        providerName,
        model: providerConfig.model,
        summaryPresent: Boolean(sessionManager.summary),
      })

      return {
        providerName,
        model: providerConfig.model,
        content: msg.content,
        session: sessionManager,
        summary: sessionManager.summary,
        toolTrace: sessionManager.getToolTrace(),
      }
    }
  }
}

export const runAgent = createRunAgent()