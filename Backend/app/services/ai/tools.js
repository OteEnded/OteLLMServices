import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { z } from 'zod'
import { getDB } from '../../../lib/utility.js'
import { readConfig } from './config-store.js'
import {
  buildOwnedFactSubject,
  buildOwnedMemoryKey,
  getActorUserId,
  parseOwnedFactSubject,
  parseOwnedMemoryKey,
} from './ownership.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const backendRoot = path.resolve(__dirname, '../../../')
export const TOOL_LOG_FILE = path.join(backendRoot, 'logs', 'ai-tool-log.txt')

const AddSchema = z.object({
  a: z.number(),
  b: z.number(),
})

const CalculateSchema = z.object({
  expression: z.string().trim().min(1),
})

const LogSchema = z.object({
  message: z.string(),
})

const ParseJsonSchema = z.object({
  input: z.string().trim().min(1),
})

const StringifyJsonSchema = z.object({
  value: z.any(),
  indent: z.number().int().min(0).max(8).optional().default(2),
})

const MemoryKeySchema = z.string().trim().min(1).max(200)
const MemoryNamespaceSchema = z.string().trim().min(1).max(100)

const SetMemorySchema = z.object({
  namespace: MemoryNamespaceSchema.optional(),
  key: MemoryKeySchema,
  value: z.any(),
})

const GetMemorySchema = z.object({
  namespace: MemoryNamespaceSchema.optional(),
  key: MemoryKeySchema,
})

const SearchMemorySchema = z.object({
  namespace: MemoryNamespaceSchema.optional(),
  query: z.string().trim().min(1),
  limit: z.number().int().min(1).max(20).optional().default(5),
})

const ListMemoriesSchema = z.object({
  namespace: MemoryNamespaceSchema.optional(),
  prefix: z.string().trim().min(1).max(200).optional(),
  limit: z.number().int().min(1).max(50).optional().default(20),
})

const DeleteMemorySchema = z.object({
  namespace: MemoryNamespaceSchema.optional(),
  key: MemoryKeySchema,
})

const FactIdentifierSchema = z.string().trim().min(1).max(200)

const UpsertMemoryFactSchema = z.object({
  subject: FactIdentifierSchema,
  attribute: FactIdentifierSchema,
  value: z.any(),
  source: z.string().trim().max(300).optional(),
  confidence: z.number().min(0).max(1).optional(),
})

const GetMemoryFactsSchema = z.object({
  subject: FactIdentifierSchema.optional(),
  attribute: FactIdentifierSchema.optional(),
  query: z.string().trim().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional().default(20),
}).refine((data) => Boolean(data.subject || data.attribute || data.query), {
  message: 'At least one of subject, attribute, or query is required',
})

const DeleteMemoryFactSchema = z.object({
  id: z.number().int().positive().optional(),
  subject: FactIdentifierSchema.optional(),
  attribute: FactIdentifierSchema.optional(),
}).refine((data) => Boolean(data.id || (data.subject && data.attribute)), {
  message: 'Provide either id or both subject and attribute',
})

const TemplateItemStatusSchema = z.enum(['draft', 'active', 'archived'])
const TemplateItemPrioritySchema = z.enum(['low', 'medium', 'high'])

const CurrentTimeSchema = z.object({
  timeZone: z.string().trim().min(1).optional(),
})

const TemplateItemListSchema = z.object({
  status: TemplateItemStatusSchema.optional(),
  limit: z.number().int().min(1).max(100).optional(),
})

const TemplateItemCreateSchema = z.object({
  name: z.string().trim().min(1),
  summary: z.string().optional().default(''),
  status: TemplateItemStatusSchema.optional().default('draft'),
  priority: TemplateItemPrioritySchema.optional().default('medium'),
})

const TemplateItemUpdateSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().trim().min(1).optional(),
  summary: z.string().optional(),
  status: TemplateItemStatusSchema.optional(),
  priority: TemplateItemPrioritySchema.optional(),
})

const ServiceOverviewSchema = z.object({}).optional().default({})

const WebSearchSchema = z.object({
  query: z.string().trim().min(1),
  count: z.number().int().min(1).max(10).optional().default(5),
})

const FetchUrlContentSchema = z.object({
  url: z.string().url(),
  maxChars: z.number().int().min(500).max(20000).optional().default(6000),
})

export const tools = [
  {
    type: 'function',
    function: {
      name: 'add',
      description: 'Add two numbers',
      parameters: {
        type: 'object',
        properties: {
          a: { type: 'number' },
          b: { type: 'number' },
        },
        required: ['a', 'b'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'calculate',
      description: 'Safely evaluate a math expression with numbers, parentheses, and operators like +, -, *, /, and % without using eval.',
      parameters: {
        type: 'object',
        properties: {
          expression: { type: 'string' },
        },
        required: ['expression'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'log',
      description: 'Log a message to the backend tool log file',
      parameters: {
        type: 'object',
        properties: {
          message: { type: 'string' },
        },
        required: ['message'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'parse_json',
      description: 'Parse a JSON string into structured data for reliable inspection or transformation.',
      parameters: {
        type: 'object',
        properties: {
          input: { type: 'string' },
        },
        required: ['input'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'stringify_json',
      description: 'Convert structured data into a formatted JSON string with controllable indentation.',
      parameters: {
        type: 'object',
        properties: {
          value: {},
          indent: { type: 'number' },
        },
        required: ['value'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_memory',
      description: 'Store or update a long-term key-value memory entry in the database so it persists beyond the current chat session.',
      parameters: {
        type: 'object',
        properties: {
          namespace: { type: 'string' },
          key: { type: 'string' },
          value: {},
        },
        required: ['key', 'value'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_memory',
      description: 'Fetch a long-term memory entry by exact key from the database.',
      parameters: {
        type: 'object',
        properties: {
          namespace: { type: 'string' },
          key: { type: 'string' },
        },
        required: ['key'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_memories',
      description: 'List stored long-term memories, optionally filtered by namespace or key prefix, so the assistant can inspect what durable memory already exists.',
      parameters: {
        type: 'object',
        properties: {
          namespace: { type: 'string' },
          prefix: { type: 'string' },
          limit: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_memory',
      description: 'Search stored long-term memories by key or value text with fuzzy-ish ranking, useful when you know part of the memory but not the exact key.',
      parameters: {
        type: 'object',
        properties: {
          namespace: { type: 'string' },
          query: { type: 'string' },
          limit: { type: 'number' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_memory',
      description: 'Delete a long-term memory entry by exact key, optionally within a namespace, when stored information is outdated or should be removed.',
      parameters: {
        type: 'object',
        properties: {
          namespace: { type: 'string' },
          key: { type: 'string' },
        },
        required: ['key'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'upsert_memory_fact',
      description: 'Store a structured durable fact as a (subject, attribute, value) triple. Use this for clean, queryable knowledge such as user profile fields, preferences, relationships, or stable facts ("subject=user, attribute=preferred_language, value=Thai"). Overwrites the existing row when the same subject+attribute combination already exists.',
      parameters: {
        type: 'object',
        properties: {
          subject: { type: 'string' },
          attribute: { type: 'string' },
          value: {},
          source: { type: 'string' },
          confidence: { type: 'number' },
        },
        required: ['subject', 'attribute', 'value'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_memory_facts',
      description: 'Retrieve structured long-term facts by subject, attribute, or free-text query. At least one filter is required. Use this to recall what is known about a specific subject (e.g. subject="user") or to scan all facts sharing an attribute (e.g. attribute="preferred_language").',
      parameters: {
        type: 'object',
        properties: {
          subject: { type: 'string' },
          attribute: { type: 'string' },
          query: { type: 'string' },
          limit: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_memory_fact',
      description: 'Delete a structured fact by id, or by exact subject+attribute pair, when the stored fact is outdated or incorrect.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'number' },
          subject: { type: 'string' },
          attribute: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_current_time',
      description: 'Get the current server time, optionally formatted for a specific IANA time zone like Asia/Kuala_Lumpur or UTC.',
      parameters: {
        type: 'object',
        properties: {
          timeZone: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_service_overview',
      description: 'Get a quick overview of the current AI service runtime, including active provider, configured providers, and database-backed counts when available.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_template_items',
      description: 'List template items from the database, optionally filtered by status and limited in size.',
      parameters: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['draft', 'active', 'archived'] },
          limit: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_template_item',
      description: 'Create a new template item in the database for simple POC task tracking.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          summary: { type: 'string' },
          status: { type: 'string', enum: ['draft', 'active', 'archived'] },
          priority: { type: 'string', enum: ['low', 'medium', 'high'] },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_template_item',
      description: 'Update an existing template item by id, including its name, summary, status, or priority.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'number' },
          name: { type: 'string' },
          summary: { type: 'string' },
          status: { type: 'string', enum: ['draft', 'active', 'archived'] },
          priority: { type: 'string', enum: ['low', 'medium', 'high'] },
        },
        required: ['id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_web',
      description: 'Search the public web for current, external, or source-backed information. Use this when the user asks for recent events, live information, official references, or facts that should be verified online. If the user needs details from a result page, follow up with fetch_url_content.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          count: { type: 'number' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fetch_url_content',
      description: 'Fetch a public web page and extract readable text content from the URL. Use this after search_web when search snippets are not enough and you need more detail from a specific result page, especially for answering questions about the page contents.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string' },
          maxChars: { type: 'number' },
        },
        required: ['url'],
      },
    },
  },
]

function ensureToolLogDirectory() {
  fs.mkdirSync(path.dirname(TOOL_LOG_FILE), { recursive: true })
}

function appendToolLog(message) {
  ensureToolLogDirectory()
  const entry = `${new Date().toISOString()} ${message}\n`
  fs.appendFileSync(TOOL_LOG_FILE, entry, 'utf8')
}

function normalizeToolArgs(args) {
  if (typeof args === 'string') {
    if (!args.trim()) {
      return {}
    }

    return JSON.parse(args)
  }

  return args || {}
}

function tokenizeExpression(expression) {
  const tokens = []
  let index = 0

  while (index < expression.length) {
    const char = expression[index]

    if (/\s/.test(char)) {
      index += 1
      continue
    }

    if (/[0-9.]/.test(char)) {
      let end = index + 1
      while (end < expression.length && /[0-9.]/.test(expression[end])) {
        end += 1
      }

      const rawNumber = expression.slice(index, end)
      if (!/^\d+(\.\d+)?$|^\.\d+$/.test(rawNumber)) {
        throw new Error(`Invalid number in expression: ${rawNumber}`)
      }

      tokens.push({ type: 'number', value: Number(rawNumber) })
      index = end
      continue
    }

    if ('+-*/%()'.includes(char)) {
      tokens.push({ type: 'symbol', value: char })
      index += 1
      continue
    }

    throw new Error(`Unsupported character in expression: ${char}`)
  }

  return tokens
}

function parseMathExpression(expression) {
  const tokens = tokenizeExpression(expression)
  let position = 0

  function peek() {
    return tokens[position] || null
  }

  function consumeSymbol(symbol) {
    const token = peek()
    if (token?.type === 'symbol' && token.value === symbol) {
      position += 1
      return true
    }

    return false
  }

  function parsePrimary() {
    const token = peek()

    if (!token) {
      throw new Error('Unexpected end of expression')
    }

    if (token.type === 'number') {
      position += 1
      return token.value
    }

    if (consumeSymbol('(')) {
      const value = parseExpressionInner()
      if (!consumeSymbol(')')) {
        throw new Error('Missing closing parenthesis')
      }
      return value
    }

    throw new Error(`Unexpected token in expression: ${token.value}`)
  }

  function parseUnary() {
    if (consumeSymbol('+')) {
      return parseUnary()
    }

    if (consumeSymbol('-')) {
      return -parseUnary()
    }

    return parsePrimary()
  }

  function parseTerm() {
    let value = parseUnary()

    while (true) {
      if (consumeSymbol('*')) {
        value *= parseUnary()
        continue
      }

      if (consumeSymbol('/')) {
        const divisor = parseUnary()
        if (divisor === 0) {
          throw new Error('Division by zero is not allowed')
        }
        value /= divisor
        continue
      }

      if (consumeSymbol('%')) {
        const divisor = parseUnary()
        if (divisor === 0) {
          throw new Error('Modulo by zero is not allowed')
        }
        value %= divisor
        continue
      }

      return value
    }
  }

  function parseExpressionInner() {
    let value = parseTerm()

    while (true) {
      if (consumeSymbol('+')) {
        value += parseTerm()
        continue
      }

      if (consumeSymbol('-')) {
        value -= parseTerm()
        continue
      }

      return value
    }
  }

  const result = parseExpressionInner()

  if (position !== tokens.length) {
    throw new Error('Expression contains unexpected trailing input')
  }

  return result
}

function describeJsonValue(value) {
  if (Array.isArray(value)) {
    return 'array'
  }

  if (value === null) {
    return 'null'
  }

  return typeof value
}

function stringifyMemoryValue(value) {
  if (typeof value === 'string') {
    return value
  }

  return JSON.stringify(value, null, 2)
}

function normalizeMemoryKey(key) {
  return String(key || '').trim()
}

function normalizeMemoryNamespace(namespace) {
  return String(namespace || '').trim()
}

function buildStoredMemoryKey(namespace, key) {
  const normalizedNamespace = normalizeMemoryNamespace(namespace)
  const normalizedKey = normalizeMemoryKey(key)

  return normalizedNamespace ? `${normalizedNamespace}::${normalizedKey}` : normalizedKey
}

function splitStoredMemoryKey(storedKey) {
  const normalized = normalizeMemoryKey(storedKey)
  const separatorIndex = normalized.indexOf('::')

  if (separatorIndex === -1) {
    return {
      namespace: null,
      key: normalized,
      storedKey: normalized,
    }
  }

  return {
    namespace: normalized.slice(0, separatorIndex) || null,
    key: normalized.slice(separatorIndex + 2),
    storedKey: normalized,
  }
}

function buildMemoryResult(row) {
  const scopedIdentity = parseOwnedMemoryKey(row.memory_key, row.owner_user_id)
  const identity = splitStoredMemoryKey(scopedIdentity.storedKey)

  return {
    ownerUserId: scopedIdentity.ownerUserId,
    namespace: identity.namespace,
    key: identity.key,
    storedKey: identity.storedKey,
    value: row.value_json,
    valueType: describeJsonValue(row.value_json),
    preview: buildMemoryPreview(row.value_text),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastAccessedAt: row.last_accessed_at,
  }
}

function buildMemoryPreview(valueText, maxLength = 180) {
  const normalized = String(valueText || '').replace(/\s+/g, ' ').trim()
  if (normalized.length <= maxLength) {
    return normalized
  }

  return `${normalized.slice(0, maxLength)}...`
}

function computeMemoryMatchScore(query, memoryKey, valueText) {
  const normalizedQuery = query.toLowerCase()
  const normalizedKey = memoryKey.toLowerCase()
  const normalizedValue = valueText.toLowerCase()
  let score = 0

  if (normalizedKey === normalizedQuery) {
    score += 120
  }

  if (normalizedKey.startsWith(normalizedQuery)) {
    score += 70
  }

  if (normalizedKey.includes(normalizedQuery)) {
    score += 45
  }

  if (normalizedValue.includes(normalizedQuery)) {
    score += 25
  }

  const queryTerms = normalizedQuery.split(/\s+/).filter(Boolean)
  if (queryTerms.length && queryTerms.every((term) => normalizedKey.includes(term) || normalizedValue.includes(term))) {
    score += 20
  }

  let subsequenceIndex = 0
  for (const char of normalizedKey) {
    if (char === normalizedQuery[subsequenceIndex]) {
      subsequenceIndex += 1
    }
    if (subsequenceIndex === normalizedQuery.length) {
      score += 12
      break
    }
  }

  return score
}

function getBraveApiKey() {
  return readConfig().braveSearch?.apiKey || ''
}

function buildWebSearchQuery(query) {
  const normalized = String(query || '').trim()

  if (!normalized) {
    return normalized
  }

  if (/\d{6,}/.test(normalized) && !/(company|business|registration|tax id|taxid|เลขนิติบุคคล|บริษัท)/i.test(normalized)) {
    return `${normalized} company tax id business registration`
  }

  return normalized
}

async function searchWeb(args) {
  const parsed = WebSearchSchema.safeParse(args)
  if (!parsed.success) {
    throw new Error('Invalid args for search_web')
  }

  const apiKey = getBraveApiKey()
  if (!apiKey) {
    throw new Error('BRAVE_API_KEY is missing. Set aiService.braveSearch.apiKey in Backend/config.json or provide env BRAVE_API_KEY.')
  }

  const builtQuery = buildWebSearchQuery(parsed.data.query)
  const url = new URL('https://api.search.brave.com/res/v1/web/search')
  url.searchParams.set('q', builtQuery)
  url.searchParams.set('count', String(parsed.data.count || 5))

  const response = await fetch(url, {
    headers: {
      'X-Subscription-Token': apiKey,
      Accept: 'application/json',
    },
  })

  if (!response.ok) {
    throw new Error(`Brave search failed (${response.status})`)
  }

  const json = await response.json()
  const results = (json?.web?.results || []).map((entry) => ({
    title: entry?.title || '',
    description: entry?.description || '',
    url: entry?.url || '',
    age: entry?.age || null,
  }))

  appendToolLog(`search_web q=${JSON.stringify(parsed.data.query)} built=${JSON.stringify(builtQuery)} results=${results.length}`)

  return {
    query: parsed.data.query,
    builtQuery,
    resultCount: results.length,
    results,
  }
}

function decodeHtmlEntities(text) {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
}

function extractTitleFromHtml(html) {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  if (!match) {
    return ''
  }

  return decodeHtmlEntities(match[1]).replace(/\s+/g, ' ').trim()
}

function stripHtmlToText(html) {
  return decodeHtmlEntities(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<\/div>/gi, '\n')
      .replace(/<\/li>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\r/g, '')
      .replace(/\t/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ ]{2,}/g, ' ')
  ).trim()
}

async function fetchUrlContent(args) {
  const parsed = FetchUrlContentSchema.safeParse(args)
  if (!parsed.success) {
    throw new Error('Invalid args for fetch_url_content')
  }

  const response = await fetch(parsed.data.url, {
    headers: {
      Accept: 'text/html,application/xhtml+xml',
      'User-Agent': 'OteLLMServices/1.0 (+https://llmservices.otenization.com)',
    },
  })

  if (!response.ok) {
    throw new Error(`Failed to fetch URL (${response.status})`)
  }

  const contentType = response.headers.get('content-type') || ''
  const raw = await response.text()
  const title = /html/i.test(contentType) ? extractTitleFromHtml(raw) : ''
  const text = /html/i.test(contentType) ? stripHtmlToText(raw) : raw.trim()
  const truncated = text.slice(0, parsed.data.maxChars)

  appendToolLog(`fetch_url_content url=${JSON.stringify(parsed.data.url)} chars=${truncated.length}`)

  return {
    url: parsed.data.url,
    title,
    contentType,
    content: truncated,
    truncated: text.length > truncated.length,
  }
}

function formatCurrentTime(timeZone) {
  const now = new Date()

  if (!timeZone) {
    return {
      iso: now.toISOString(),
      local: now.toString(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'server-local',
    }
  }

  return {
    iso: now.toISOString(),
    local: new Intl.DateTimeFormat('en-US', {
      dateStyle: 'full',
      timeStyle: 'long',
      timeZone,
    }).format(now),
    timeZone,
  }
}

function calculateExpression(args) {
  const parsed = CalculateSchema.safeParse(args)
  if (!parsed.success) {
    throw new Error('Invalid args for calculate')
  }

  return {
    expression: parsed.data.expression,
    result: parseMathExpression(parsed.data.expression),
  }
}

function parseJson(args) {
  const parsed = ParseJsonSchema.safeParse(args)
  if (!parsed.success) {
    throw new Error('Invalid args for parse_json')
  }

  try {
    const value = JSON.parse(parsed.data.input)

    return {
      value,
      valueType: describeJsonValue(value),
    }
  } catch (error) {
    throw new Error(`Invalid JSON input: ${error instanceof Error ? error.message : 'Parse failed'}`)
  }
}

function stringifyJson(args) {
  const parsed = StringifyJsonSchema.safeParse(args)
  if (!parsed.success) {
    throw new Error('Invalid args for stringify_json')
  }

  try {
    return {
      json: JSON.stringify(parsed.data.value, null, parsed.data.indent),
      valueType: describeJsonValue(parsed.data.value),
    }
  } catch (error) {
    throw new Error(`Unable to stringify value: ${error instanceof Error ? error.message : 'Stringify failed'}`)
  }
}

async function setMemory(args, context = {}) {
  const parsed = SetMemorySchema.safeParse(args)
  if (!parsed.success) {
    throw new Error('Invalid args for set_memory')
  }

  const AiMemories = getRequiredModel('AiMemories')
  const ownerUserId = getActorUserId(context)
  const memoryKey = buildOwnedMemoryKey(ownerUserId, buildStoredMemoryKey(parsed.data.namespace, parsed.data.key))
  const valueText = stringifyMemoryValue(parsed.data.value)
  const existing = await AiMemories.findByPk(memoryKey)

  if (existing) {
    await existing.update({
      value_json: parsed.data.value,
      value_text: valueText,
    })

    const memory = buildMemoryResult(existing)
    return {
      namespace: memory.namespace,
      key: memory.key,
      storedKey: memory.storedKey,
      value: memory.value,
      updated: true,
      updatedAt: memory.updatedAt,
    }
  }

  const created = await AiMemories.create({
    owner_user_id: ownerUserId,
    memory_key: memoryKey,
    value_json: parsed.data.value,
    value_text: valueText,
  })

  const memory = buildMemoryResult(created)
  return {
    namespace: memory.namespace,
    key: memory.key,
    storedKey: memory.storedKey,
    value: memory.value,
    updated: false,
    createdAt: memory.createdAt,
    updatedAt: memory.updatedAt,
  }
}

async function getMemory(args, context = {}) {
  const parsed = GetMemorySchema.safeParse(args)
  if (!parsed.success) {
    throw new Error('Invalid args for get_memory')
  }

  const AiMemories = getRequiredModel('AiMemories')
  const ownerUserId = getActorUserId(context)
  const cleanKey = buildStoredMemoryKey(parsed.data.namespace, parsed.data.key)
  const memoryKey = buildOwnedMemoryKey(ownerUserId, cleanKey)
  const row = await AiMemories.findByPk(memoryKey)

  if (!row) {
    return {
      namespace: normalizeMemoryNamespace(parsed.data.namespace) || null,
      key: normalizeMemoryKey(parsed.data.key),
      storedKey: cleanKey,
      found: false,
      value: null,
    }
  }

  const previousUpdatedAt = row.updated_at

  await row.update({
    last_accessed_at: new Date(),
  }, {
    silent: true,
  })

  const memory = buildMemoryResult(row)
  return {
    namespace: memory.namespace,
    key: memory.key,
    storedKey: memory.storedKey,
    found: true,
    value: memory.value,
    createdAt: memory.createdAt,
    updatedAt: previousUpdatedAt,
    lastAccessedAt: memory.lastAccessedAt,
  }
}

async function listMemories(args, context = {}) {
  const parsed = ListMemoriesSchema.safeParse(args)
  if (!parsed.success) {
    throw new Error('Invalid args for list_memories')
  }

  const AiMemories = getRequiredModel('AiMemories')
  const ownerUserId = getActorUserId(context)
  const namespace = normalizeMemoryNamespace(parsed.data.namespace)
  const prefix = parsed.data.prefix ? normalizeMemoryKey(parsed.data.prefix) : ''
  const rows = await AiMemories.findAll({
    where: {
      owner_user_id: ownerUserId,
    },
    order: [['updated_at', 'DESC']],
    limit: 200,
  })

  const results = rows
    .map((row) => buildMemoryResult(row))
    .filter((entry) => !namespace || entry.namespace === namespace)
    .filter((entry) => !prefix || entry.key.startsWith(prefix))
    .slice(0, parsed.data.limit)

  return {
    namespace: namespace || null,
    prefix: prefix || null,
    resultCount: results.length,
    results,
  }
}

async function searchMemory(args, context = {}) {
  const parsed = SearchMemorySchema.safeParse(args)
  if (!parsed.success) {
    throw new Error('Invalid args for search_memory')
  }

  const AiMemories = getRequiredModel('AiMemories')
  const ownerUserId = getActorUserId(context)
  const namespace = normalizeMemoryNamespace(parsed.data.namespace)
  const rows = await AiMemories.findAll({
    where: {
      owner_user_id: ownerUserId,
    },
    order: [['updated_at', 'DESC']],
    limit: 200,
  })

  const results = rows
    .map((row) => {
      const score = computeMemoryMatchScore(parsed.data.query, row.memory_key, row.value_text)
      const memory = buildMemoryResult(row)
      return {
        ...memory,
        score,
      }
    })
    .filter((entry) => !namespace || entry.namespace === namespace)
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score || String(right.updatedAt).localeCompare(String(left.updatedAt)))
    .slice(0, parsed.data.limit)

  return {
    namespace: namespace || null,
    query: parsed.data.query,
    resultCount: results.length,
    results,
  }
}

async function deleteMemory(args, context = {}) {
  const parsed = DeleteMemorySchema.safeParse(args)
  if (!parsed.success) {
    throw new Error('Invalid args for delete_memory')
  }

  const AiMemories = getRequiredModel('AiMemories')
  const ownerUserId = getActorUserId(context)
  const cleanKey = buildStoredMemoryKey(parsed.data.namespace, parsed.data.key)
  const memoryKey = buildOwnedMemoryKey(ownerUserId, cleanKey)
  const row = await AiMemories.findByPk(memoryKey)

  if (!row) {
    return {
      namespace: normalizeMemoryNamespace(parsed.data.namespace) || null,
      key: normalizeMemoryKey(parsed.data.key),
      storedKey: cleanKey,
      deleted: false,
    }
  }

  const memory = buildMemoryResult(row)
  await row.destroy()

  return {
    namespace: memory.namespace,
    key: memory.key,
    storedKey: memory.storedKey,
    deleted: true,
  }
}

function buildMemoryFactResult(row) {
  const subjectIdentity = parseOwnedFactSubject(row.subject, row.owner_user_id)
  return {
    id: row.id,
    ownerUserId: subjectIdentity.ownerUserId,
    subject: subjectIdentity.subject,
    attribute: row.attribute,
    value: row.value_json,
    valueType: describeJsonValue(row.value_json),
    preview: buildMemoryPreview(row.value_text),
    source: row.source || null,
    confidence: row.confidence,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function computeFactMatchScore(query, subject, attribute, valueText) {
  const normalizedQuery = query.toLowerCase()
  const normalizedSubject = String(subject || '').toLowerCase()
  const normalizedAttribute = String(attribute || '').toLowerCase()
  const normalizedValue = String(valueText || '').toLowerCase()
  let score = 0

  if (normalizedSubject === normalizedQuery || normalizedAttribute === normalizedQuery) {
    score += 120
  }

  if (normalizedSubject.includes(normalizedQuery)) {
    score += 60
  }

  if (normalizedAttribute.includes(normalizedQuery)) {
    score += 50
  }

  if (normalizedValue.includes(normalizedQuery)) {
    score += 30
  }

  const terms = normalizedQuery.split(/\s+/).filter(Boolean)
  if (terms.length && terms.every((term) => (
    normalizedSubject.includes(term) || normalizedAttribute.includes(term) || normalizedValue.includes(term)
  ))) {
    score += 20
  }

  return score
}

async function upsertMemoryFact(args, context = {}) {
  const parsed = UpsertMemoryFactSchema.safeParse(args)
  if (!parsed.success) {
    throw new Error('Invalid args for upsert_memory_fact')
  }

  const AiMemoryFacts = getRequiredModel('AiMemoryFacts')
  const ownerUserId = getActorUserId(context)
  const scopedSubject = buildOwnedFactSubject(ownerUserId, parsed.data.subject)
  const valueText = stringifyMemoryValue(parsed.data.value)
  const existing = await AiMemoryFacts.findOne({
    where: {
      owner_user_id: ownerUserId,
      subject: scopedSubject,
      attribute: parsed.data.attribute,
    },
  })

  const updates = {
    value_json: parsed.data.value,
    value_text: valueText,
  }

  if (parsed.data.source !== undefined) {
    updates.source = parsed.data.source || null
  }

  if (parsed.data.confidence !== undefined) {
    updates.confidence = parsed.data.confidence
  }

  if (existing) {
    await existing.update(updates)
    const fact = buildMemoryFactResult(existing)
    return {
      ...fact,
      updated: true,
    }
  }

  const created = await AiMemoryFacts.create({
    owner_user_id: ownerUserId,
    subject: scopedSubject,
    attribute: parsed.data.attribute,
    value_json: parsed.data.value,
    value_text: valueText,
    source: parsed.data.source || null,
    confidence: parsed.data.confidence ?? null,
  })

  return {
    ...buildMemoryFactResult(created),
    updated: false,
  }
}

async function getMemoryFacts(args, context = {}) {
  const parsed = GetMemoryFactsSchema.safeParse(args)
  if (!parsed.success) {
    const message = parsed.error?.issues?.[0]?.message || 'Invalid args for get_memory_facts'
    throw new Error(message)
  }

  const AiMemoryFacts = getRequiredModel('AiMemoryFacts')
  const ownerUserId = getActorUserId(context)
  const where = {
    owner_user_id: ownerUserId,
  }
  if (parsed.data.subject) where.subject = buildOwnedFactSubject(ownerUserId, parsed.data.subject)
  if (parsed.data.attribute) where.attribute = parsed.data.attribute

  const rows = await AiMemoryFacts.findAll({
    where,
    order: [['updated_at', 'DESC']],
    limit: parsed.data.query ? 200 : parsed.data.limit,
  })

  let results = rows.map((row) => buildMemoryFactResult(row))

  if (parsed.data.query) {
    results = results
      .map((fact) => ({
        ...fact,
        score: computeFactMatchScore(parsed.data.query, fact.subject, fact.attribute, fact.preview),
      }))
      .filter((fact) => fact.score > 0)
      .sort((left, right) => right.score - left.score)
      .slice(0, parsed.data.limit)
  }

  return {
    subject: parsed.data.subject || null,
    attribute: parsed.data.attribute || null,
    query: parsed.data.query || null,
    resultCount: results.length,
    results,
  }
}

async function deleteMemoryFact(args, context = {}) {
  const parsed = DeleteMemoryFactSchema.safeParse(args)
  if (!parsed.success) {
    const message = parsed.error?.issues?.[0]?.message || 'Invalid args for delete_memory_fact'
    throw new Error(message)
  }

  const AiMemoryFacts = getRequiredModel('AiMemoryFacts')
  const ownerUserId = getActorUserId(context)
  const row = parsed.data.id
    ? await AiMemoryFacts.findOne({ where: { id: parsed.data.id, owner_user_id: ownerUserId } })
    : await AiMemoryFacts.findOne({
        where: {
          owner_user_id: ownerUserId,
          subject: buildOwnedFactSubject(ownerUserId, parsed.data.subject),
          attribute: parsed.data.attribute,
        },
      })

  if (!row) {
    return {
      id: parsed.data.id || null,
      subject: parsed.data.subject || null,
      attribute: parsed.data.attribute || null,
      deleted: false,
    }
  }

  const fact = buildMemoryFactResult(row)
  await row.destroy()

  return {
    ...fact,
    deleted: true,
  }
}

function getRequiredModel(name) {
  const db = getDB()
  const model = db?.[name]

  if (!model) {
    throw new Error(`${name} model is unavailable. Enable and configure the database in Backend/config.json.`)
  }

  return model
}

async function listTemplateItems(args) {
  const parsed = TemplateItemListSchema.safeParse(args)
  if (!parsed.success) {
    throw new Error('Invalid args for list_template_items')
  }

  const TemplateItems = getRequiredModel('TemplateItems')
  const where = {}

  if (parsed.data.status) {
    where.status = parsed.data.status
  }

  const rows = await TemplateItems.findAll({
    where,
    order: [['updated_at', 'DESC']],
    limit: parsed.data.limit || 20,
  })

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    summary: row.summary,
    status: row.status,
    priority: row.priority,
    updatedAt: row.updated_at,
  }))
}

async function createTemplateItem(args) {
  const parsed = TemplateItemCreateSchema.safeParse(args)
  if (!parsed.success) {
    throw new Error('Invalid args for create_template_item')
  }

  const TemplateItems = getRequiredModel('TemplateItems')
  const row = await TemplateItems.create({
    name: parsed.data.name,
    summary: parsed.data.summary || '',
    status: parsed.data.status,
    priority: parsed.data.priority,
  })

  return {
    id: row.id,
    name: row.name,
    summary: row.summary,
    status: row.status,
    priority: row.priority,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

async function updateTemplateItem(args) {
  const parsed = TemplateItemUpdateSchema.safeParse(args)
  if (!parsed.success) {
    throw new Error('Invalid args for update_template_item')
  }

  const TemplateItems = getRequiredModel('TemplateItems')
  const row = await TemplateItems.findByPk(parsed.data.id)

  if (!row) {
    throw new Error(`Template item not found: ${parsed.data.id}`)
  }

  const updates = {}
  if (parsed.data.name !== undefined) updates.name = parsed.data.name
  if (parsed.data.summary !== undefined) updates.summary = parsed.data.summary
  if (parsed.data.status !== undefined) updates.status = parsed.data.status
  if (parsed.data.priority !== undefined) updates.priority = parsed.data.priority

  await row.update(updates)

  return {
    id: row.id,
    name: row.name,
    summary: row.summary,
    status: row.status,
    priority: row.priority,
    updatedAt: row.updated_at,
  }
}

async function getServiceOverview(args) {
  const parsed = ServiceOverviewSchema.safeParse(args)
  if (!parsed.success) {
    throw new Error('Invalid args for get_service_overview')
  }

  const config = readConfig()
  const db = getDB()
  const sessionCount = db?.AiSessions ? await db.AiSessions.count() : null
  const memoryEntryCount = db?.AiMemories ? await db.AiMemories.count() : null
  const memoryFactCount = db?.AiMemoryFacts ? await db.AiMemoryFacts.count() : null
  const templateItemCount = db?.TemplateItems ? await db.TemplateItems.count() : null

  return {
    activeProvider: config.activeProvider,
    providers: Object.keys(config.providers || {}),
    databaseEnabled: Boolean(db),
    sessionCount,
    memoryEntryCount,
    memoryFactCount,
    templateItemCount,
    maxToolCalls: config.maxToolCalls,
  }
}

export async function executeTool(name, args, context = {}) {
  const normalizedArgs = normalizeToolArgs(args)

  switch (name) {
    case 'add': {
      const parsed = AddSchema.safeParse(normalizedArgs)
      if (!parsed.success) {
        throw new Error('Invalid args for add')
      }

      return parsed.data.a + parsed.data.b
    }

    case 'calculate':
      return calculateExpression(normalizedArgs)

    case 'log': {
      const parsed = LogSchema.safeParse(normalizedArgs)
      if (!parsed.success) {
        throw new Error('Invalid args for log')
      }

      appendToolLog(parsed.data.message)
      return 'logged'
    }

    case 'parse_json':
      return parseJson(normalizedArgs)

    case 'stringify_json':
      return stringifyJson(normalizedArgs)

    case 'set_memory':
      return setMemory(normalizedArgs, context)

    case 'get_memory':
      return getMemory(normalizedArgs, context)

    case 'search_memory':
      return searchMemory(normalizedArgs, context)

    case 'list_memories':
      return listMemories(normalizedArgs, context)

    case 'delete_memory':
      return deleteMemory(normalizedArgs, context)

    case 'upsert_memory_fact':
      return upsertMemoryFact(normalizedArgs, context)

    case 'get_memory_facts':
      return getMemoryFacts(normalizedArgs, context)

    case 'delete_memory_fact':
      return deleteMemoryFact(normalizedArgs, context)

    case 'get_current_time': {
      const parsed = CurrentTimeSchema.safeParse(normalizedArgs)
      if (!parsed.success) {
        throw new Error('Invalid args for get_current_time')
      }

      return formatCurrentTime(parsed.data.timeZone)
    }

    case 'get_service_overview':
      return getServiceOverview(normalizedArgs)

    case 'list_template_items':
      return listTemplateItems(normalizedArgs)

    case 'create_template_item':
      return createTemplateItem(normalizedArgs)

    case 'update_template_item':
      return updateTemplateItem(normalizedArgs)

    case 'search_web':
      return searchWeb(normalizedArgs)

    case 'fetch_url_content':
      return fetchUrlContent(normalizedArgs)

    default:
      throw new Error('Unknown tool')
  }
}