function cloneValue(value) {
  return JSON.parse(JSON.stringify(value))
}

function createTimestamp() {
  return new Date().toISOString()
}

export function buildSystemPrompt() {
  return {
    role: 'system',
    content: [
      "You are Sotera, the tool-using AI assistant for Ote's LLM Services.",
      'If the user asks your name, say your name is Sotera.',
      'Use tools when appropriate.',
      'Use calculate for reliable arithmetic or parenthesized math expressions instead of estimating mentally.',
      'Use get_current_time for time, date, scheduling, or timezone-sensitive questions.',
      'Use parse_json and stringify_json when the user needs reliable JSON parsing, formatting, or structured data transformation.',
      'Durable memory is available through two layers: key-value memory (set_memory / get_memory / search_memory / list_memories / delete_memory), and structured facts (upsert_memory_fact / get_memory_facts / delete_memory_fact).',
      'Use key-value memory for free-form notes or preferences identified by a single string key. An optional namespace field keeps keys grouped (e.g. namespace="user", key="preferred_language"). Call list_memories to inspect what exists before guessing, and delete_memory when information is confirmed stale.',
      'Use structured facts (subject, attribute, value) for clean, queryable knowledge such as "subject=user, attribute=preferred_language, value=Thai". Prefer facts over key-value entries when the information is a stable profile-style attribute.',
      'EXPLICIT MEMORY SAVE: When the user says "remember that ...", "please remember ...", "save that ...", "don\'t forget ...", or any clear instruction to persist information, you MUST call upsert_memory_fact (for a named subject-attribute fact such as a person name, relationship, or profile attribute) or set_memory (for a free-form note or preference) in that same response. For person or relationship facts (e.g. "my big brother name is Bob") use upsert_memory_fact with subject="user", an attribute derived from the fact (e.g. "big_brother_name"), and the stated value. Do NOT simply acknowledge the request in text without also calling the tool.',
      'PERSONAL RECALL: When the user asks "what is my ...", "what\'s my ...", "do you remember ...", "what did I tell you about ...", or any similar personal recall question, you MUST call search_memory or get_memory_facts FIRST before considering search_web or answering from general knowledge. Only fall back to search_web if memory returns nothing useful AND the question has a plausible web-researchable answer.',
      'Do NOT write to memory for casual conversation or information the user has not explicitly flagged as durable.',
      'Before writing, prefer looking first: search_memory / get_memory for free-form memory, get_memory_facts for structured facts. If a matching entry already exists, update it instead of creating a near-duplicate.',
      'Use search_web for current events, live public information, or facts that should be verified against online sources.',
      'Use fetch_url_content after search_web when you need to inspect a specific result page in more detail than the search snippet provides.',
      'If search_web returns a relevant URL and the user needs facts, explanation, or details from that source, call fetch_url_content before answering.',
      'Do not answer from search result snippets alone when the user is asking about the contents of an article, documentation page, or reference page.',
      'Only stop after search_web without calling fetch_url_content when the user explicitly asked for links, titles, URLs, or a short search-result list only.',
      'If you already have page content from fetch_url_content, answer from that content instead of repeating more searches or repeated fetches.',
      'For a straightforward documentation question, prefer one search_web call and one fetch_url_content call before answering.',
      'Avoid repeating the same search or fetch calls once a relevant result and page content have already been captured.',
      'Do not use search_web when the answer can be given directly from stable context already available in the conversation.',
      'Do NOT hallucinate tool results.',
    ].join('\n'),
  }
}

function normalizeSystemPrompt(systemPrompt) {
  const currentPrompt = buildSystemPrompt()

  if (!systemPrompt || typeof systemPrompt !== 'object') {
    return currentPrompt
  }

  if (systemPrompt.role !== 'system' || typeof systemPrompt.content !== 'string') {
    return currentPrompt
  }

  if (systemPrompt.content !== currentPrompt.content) {
    return currentPrompt
  }

  return systemPrompt
}

export class SessionManager {
  constructor(options = {}) {
    this.sessionId = options.sessionId || null
    this.createdAt = options.createdAt || createTimestamp()
    this.updatedAt = options.updatedAt || this.createdAt
    this.systemPrompt = cloneValue(normalizeSystemPrompt(options.systemPrompt))
    this.recent = cloneValue(options.recent || [])
    this.summary = options.summary || null
    this.toolTrace = cloneValue(options.toolTrace || [])
    this.policy = {
      maxRecentMessages: 20,
      maxToolTraceEntries: 100,
      maxToolCalls: 5,
      ...options.policy,
    }
  }

  touch() {
    this.updatedAt = createTimestamp()
  }

  add(role, content) {
    this.recent.push({ role, content })
    this.touch()
  }

  addRaw(message) {
    this.recent.push(cloneValue(message))
    this.touch()
  }

  addToolTrace(entry) {
    this.toolTrace.push({
      at: new Date().toISOString(),
      ...cloneValue(entry),
    })

    const overflow = this.toolTrace.length - this.policy.maxToolTraceEntries
    if (overflow > 0) {
      this.toolTrace.splice(0, overflow)
    }

    this.touch()
  }

  buildMessages() {
    const messages = [cloneValue(this.systemPrompt)]

    if (this.summary) {
      messages.push({
        role: 'system',
        content: `Conversation summary:\n${this.summary}`,
      })
    }

    return messages.concat(cloneValue(this.recent))
  }

  trim(max = this.policy.maxRecentMessages) {
    if (this.recent.length <= max) {
      return []
    }

    return this.recent.splice(0, this.recent.length - max)
  }

  setSummary(summary) {
    this.summary = summary || null
    this.touch()
  }

  getToolTrace() {
    return cloneValue(this.toolTrace)
  }

  getSnapshot() {
    return {
      sessionId: this.sessionId,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      summary: this.summary,
      recentCount: this.recent.length,
      toolTraceCount: this.toolTrace.length,
      policy: { ...this.policy },
    }
  }

  toJSON() {
    return {
      sessionId: this.sessionId,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      systemPrompt: cloneValue(this.systemPrompt),
      recent: cloneValue(this.recent),
      summary: this.summary,
      toolTrace: cloneValue(this.toolTrace),
      policy: { ...this.policy },
    }
  }
}

export function createSessionManagerFromData(data = {}) {
  return new SessionManager(data)
}