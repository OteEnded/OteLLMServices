import {
  getActiveProviderName,
  getProviderConfig,
  listProviderNames,
  readConfig,
  setActiveProvider,
  setProviderModel,
  setProviderReasoning,
} from './ai/config-store.js'
import { callProvider, listProviderModels } from './ai/providers.js'
import { getSessionPolicy, runAgent } from './ai/agent-service.js'
import { SessionManager } from './ai/session-manager.js'
import {
  deleteSessions,
  deleteSession,
  getSessionDirectory,
  listSessions,
  loadSession,
  renameSession,
  saveSession,
} from './ai/session-store.js'
import { tools } from './ai/tools.js'
import { requireAuthenticatedUser, getOwnedUserFilter, requireAiModelAccessUser, canSelectAiModels } from './auth-service.js'
import { parseOwnedFactSubject, parseOwnedMemoryKey } from './ai/ownership.js'

const MEMORY_TOOL_NAMES = new Set(['set_memory', 'upsert_memory_fact'])
const MEMBER_DEFAULT_PROVIDER_NAME = 'siliconflow'
const MEMBER_DEFAULT_MODEL = 'deepseek-ai/DeepSeek-V3.2'

function normalizeMemoryNamespace(value) {
  const normalized = String(value || '').trim()
  return normalized || null
}

function normalizeMemoryKey(value) {
  const normalized = String(value || '').trim()
  if (!normalized) {
    throw new Error('Memory key is required')
  }
  return normalized
}

function buildStoredMemoryKey(namespace, key) {
  const normalizedNamespace = normalizeMemoryNamespace(namespace)
  const normalizedKey = normalizeMemoryKey(key)
  return normalizedNamespace ? `${normalizedNamespace}::${normalizedKey}` : normalizedKey
}

function splitStoredMemoryKey(storedKey) {
  const raw = String(storedKey || '')
  const separatorIndex = raw.indexOf('::')

  if (separatorIndex === -1) {
    return {
      storedKey: raw,
      namespace: null,
      key: raw,
    }
  }

  return {
    storedKey: raw,
    namespace: raw.slice(0, separatorIndex) || null,
    key: raw.slice(separatorIndex + 2),
  }
}

function buildMemoryPreview(valueText) {
  const text = String(valueText || '').trim().replace(/\s+/g, ' ')
  return text.length > 160 ? `${text.slice(0, 160)}...` : text
}

function buildKeyValueMemoryResult(row) {
  const scopedIdentity = parseOwnedMemoryKey(row.memory_key, row.owner_user_id)
  const keyParts = splitStoredMemoryKey(scopedIdentity.storedKey)
  return {
    kind: 'key-value',
    ownerUserId: scopedIdentity.ownerUserId,
    namespace: keyParts.namespace,
    key: keyParts.key,
    storedKey: keyParts.storedKey,
    value: row.value_json,
    preview: buildMemoryPreview(row.value_text),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastAccessedAt: row.last_accessed_at || null,
  }
}

function buildFactMemoryResult(row) {
  const subjectIdentity = parseOwnedFactSubject(row.subject, row.owner_user_id)
  return {
    kind: 'fact',
    ownerUserId: subjectIdentity.ownerUserId,
    id: row.id,
    subject: subjectIdentity.subject,
    attribute: row.attribute,
    value: row.value_json,
    preview: buildMemoryPreview(row.value_text),
    source: row.source || null,
    confidence: row.confidence ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function getRequiredMemoryModels(db) {
  const AiMemories = db?.AiMemories || null
  const AiMemoryFacts = db?.AiMemoryFacts || null

  if (!AiMemories || !AiMemoryFacts) {
    throw new Error('Memory database models are not available')
  }

  return { AiMemories, AiMemoryFacts }
}

function sanitizeProviderConfig(name, providerConfig) {
  return {
    name,
    kind: providerConfig.kind || 'unknown',
    model: providerConfig.model || '',
    defaultModels: Array.from(new Set([providerConfig.model].filter(Boolean))),
    endpoint:
      providerConfig.baseURL ||
      providerConfig.apiUrl ||
      providerConfig.host ||
      '',
    hasApiKey: Boolean(providerConfig.apiKey),
    headerNames: Object.keys(providerConfig.headers || {}),
    reasoning: providerConfig.reasoning || { enabled: false },
  }
}

function buildSessionPayload(sessionManager, metadata = {}) {
  return {
    sessionId: sessionManager.sessionId,
    ownerUserId: metadata.ownerUserId || null,
    createdAt: sessionManager.createdAt,
    updatedAt: sessionManager.updatedAt,
    providerName: metadata.providerName || null,
    model: metadata.model || null,
    title: metadata.title || null,
    summary: sessionManager.summary,
    recent: sessionManager.recent,
    toolTrace: sessionManager.toolTrace,
    snapshot: sessionManager.getSnapshot(),
  }
}

async function attachOwnerMetadata(entries, db = null) {
  const ownerIds = Array.from(new Set(entries.map((entry) => Number(entry.ownerUserId)).filter((value) => Number.isInteger(value) && value > 0)))
  if (!ownerIds.length || !db?.Users) {
    return entries
  }

  const rows = await db.Users.findAll({
    where: {
      id: ownerIds,
    },
    raw: true,
  })
  const userMap = new Map(rows.map((row) => [Number(row.id), { ownerName: row.name, ownerUsername: row.username }]))

  return entries.map((entry) => ({
    ...entry,
    ...(userMap.get(Number(entry.ownerUserId)) || {}),
  }))
}

function buildSessionAccess(actor, requestedOwnerUserId = null) {
  requireAuthenticatedUser(actor)
  const ownerUserId = getOwnedUserFilter(actor, requestedOwnerUserId)
  return {
    ownerUserId,
  }
}

async function suggestSessionTitle(providerName, providerConfig, userInput, assistantReply) {
  try {
    const messages = [
      {
        role: 'system',
        content: 'Generate a concise 3-6 word chat conversation title. Return only the title text — no quotes, no punctuation at the end.',
      },
      {
        role: 'user',
        content: `User: "${String(userInput).slice(0, 300)}"\nAssistant: "${String(assistantReply || '').slice(0, 300)}"`,
      },
    ]
    const msg = await callProvider(providerName, providerConfig, messages, [])
    const raw = (msg.content || '').trim().replace(/^["']+|["']+$/g, '').slice(0, 80)
    return raw || null
  } catch {
    return null
  }
}

async function suggestTitleFromConversation(providerName, providerConfig, conversationText) {
  try {
    const messages = [
      {
        role: 'system',
        content: 'Generate a concise 3-6 word chat conversation title based on the conversation below. Return only the title text — no quotes, no punctuation at the end.',
      },
      { role: 'user', content: conversationText },
    ]
    const msg = await callProvider(providerName, providerConfig, messages, [])
    const raw = (msg.content || '').trim().replace(/^["']+|["']+$/g, '').slice(0, 80)
    return raw || null
  } catch {
    return null
  }
}

function buildToolsPayload() {
  return tools.map((tool) => ({
    name: tool.function?.name || 'unknown',
    description: tool.function?.description || '',
    parameters: tool.function?.parameters || {},
  }))
}

function getResolvedProvider(providerName, model, config = readConfig()) {
  const resolvedProviderName = providerName || getActiveProviderName(config)
  const providerConfig = getProviderConfig(resolvedProviderName, config)

  return {
    providerName: resolvedProviderName,
    model: model || providerConfig.model,
    providerConfig,
  }
}

function getMemberDefaultProvider(config = readConfig()) {
  const providerConfig = getProviderConfig(MEMBER_DEFAULT_PROVIDER_NAME, config)
  return {
    providerName: MEMBER_DEFAULT_PROVIDER_NAME,
    model: MEMBER_DEFAULT_MODEL,
    providerConfig: {
      ...providerConfig,
      model: MEMBER_DEFAULT_MODEL,
    },
  }
}

function getResolvedProviderForActor(actor, providerName, model, config = readConfig()) {
  requireAuthenticatedUser(actor)
  if (canSelectAiModels(actor)) {
    return getResolvedProvider(providerName, model, config)
  }
  return getMemberDefaultProvider(config)
}

function isMissingSessionError(error) {
  return Boolean(error?.code === 'ENOENT' || /ENOENT|no such file/i.test(error?.message || ''))
}

export function getAiServiceMeta(actor = null) {
  const config = readConfig()
  const providerAccess = actor && !canSelectAiModels(actor)
    ? getMemberDefaultProvider(config)
    : null
  const activeProviderName = providerAccess?.providerName || getActiveProviderName(config)
  const toolsPayload = buildToolsPayload()
  const providerNames = providerAccess ? [providerAccess.providerName] : listProviderNames(config)

  return {
    name: 'AI Tools Calling Service',
    activeProviderName,
    sessionPolicy: getSessionPolicy(config),
    sessionDirectory: getSessionDirectory(config),
    providers: providerNames.map((providerName) => {
      if (providerAccess?.providerName === providerName) {
        return sanitizeProviderConfig(providerName, providerAccess.providerConfig)
      }
      return sanitizeProviderConfig(providerName, getProviderConfig(providerName, config))
    }),
    tools: toolsPayload,
    toolCount: toolsPayload.length,
    generatedAt: new Date().toISOString(),
  }
}

export async function getAiProviderModels(providerName, actor = null) {
  const config = readConfig()
  if (actor && !canSelectAiModels(actor)) {
    return {
      providerName: MEMBER_DEFAULT_PROVIDER_NAME,
      activeModel: MEMBER_DEFAULT_MODEL,
      models: [
        {
          id: MEMBER_DEFAULT_MODEL,
          label: MEMBER_DEFAULT_MODEL,
          source: 'default',
        },
      ],
      usedFallback: false,
    }
  }
  const providerConfig = getProviderConfig(providerName, config)
  const defaultModels = Array.from(new Set([providerConfig.model].filter(Boolean))).map((id) => ({
    id,
    label: id,
    source: 'default',
  }))

  try {
    const discovered = await listProviderModels(providerName, providerConfig)
    const mergedModels = []
    const seen = new Set()

    for (const model of [...defaultModels, ...discovered.map((entry) => ({ ...entry, source: 'provider' }))]) {
      if (seen.has(model.id)) {
        continue
      }

      seen.add(model.id)
      mergedModels.push(model)
    }

    return {
      providerName,
      activeModel: providerConfig.model || '',
      models: mergedModels,
      usedFallback: false,
    }
  } catch (error) {
    return {
      providerName,
      activeModel: providerConfig.model || '',
      models: defaultModels,
      usedFallback: true,
      warning: error instanceof Error ? error.message : 'Failed to discover provider models',
    }
  }
}

export function updateAiServiceConfig(options = {}, actor) {
  requireAiModelAccessUser(actor)
  const { activeProviderName, providerName, model, reasoning } = options

  if (activeProviderName) {
    setActiveProvider(activeProviderName)
  }

  const nextProviderName = providerName || activeProviderName

  if (nextProviderName && model) {
    setProviderModel(nextProviderName, model)
  }

  if (nextProviderName && reasoning) {
    setProviderReasoning(nextProviderName, reasoning)
  }

  return getAiServiceMeta()
}

export async function listAiSessions(actor, db = null, requestedOwnerUserId = null) {
  const access = buildSessionAccess(actor, requestedOwnerUserId)
  const rows = await listSessions(readConfig(), db, access)
  return attachOwnerMetadata(rows, db)
}

export async function listAiMemoryEntries(actor, db = null, requestedOwnerUserId = null) {
  requireAuthenticatedUser(actor)
  const { AiMemories, AiMemoryFacts } = getRequiredMemoryModels(db)
  const ownerUserId = getOwnedUserFilter(actor, requestedOwnerUserId)
  const [memoryRows, factRows] = await Promise.all([
    AiMemories.findAll({
      where: {
        ...(ownerUserId ? { owner_user_id: ownerUserId } : {}),
      },
      order: [['updated_at', 'DESC']],
      limit: 200,
    }),
    AiMemoryFacts.findAll({
      where: {
        ...(ownerUserId ? { owner_user_id: ownerUserId } : {}),
      },
      order: [['updated_at', 'DESC']],
      limit: 200,
    }),
  ])

  const keyValueEntries = await attachOwnerMetadata(memoryRows.map((row) => buildKeyValueMemoryResult(row)), db)
  const factEntries = await attachOwnerMetadata(factRows.map((row) => buildFactMemoryResult(row)), db)

  return {
    keyValueEntries,
    factEntries,
    totalCount: keyValueEntries.length + factEntries.length,
  }
}

export async function deleteAiMemoryEntry(actor, input = {}, db = null) {
  requireAuthenticatedUser(actor)
  const { AiMemories, AiMemoryFacts } = getRequiredMemoryModels(db)
  const ownerUserId = getOwnedUserFilter(actor, input.ownerUserId)
  const kind = String(input.kind || '').trim().toLowerCase()

  if (kind === 'key-value') {
    const cleanStoredKey = input.storedKey
      ? String(input.storedKey).trim()
      : buildStoredMemoryKey(input.namespace, input.key)

    if (!cleanStoredKey) {
      throw new Error('storedKey or namespace+key is required for key-value memory deletion')
    }

    const rawStoredKey = ownerUserId ? `u:${ownerUserId}::${cleanStoredKey}` : cleanStoredKey
    const row = await AiMemories.findOne({
      where: {
        memory_key: rawStoredKey,
        ...(ownerUserId ? { owner_user_id: ownerUserId } : {}),
      },
    })

    if (!row) {
      return {
        kind: 'key-value',
        ownerUserId: ownerUserId || null,
        storedKey: cleanStoredKey,
        deleted: false,
      }
    }

    const memory = buildKeyValueMemoryResult(row)
    await row.destroy()

    return {
      ...memory,
      deleted: true,
    }
  }

  if (kind === 'fact') {
    const cleanSubject = input.subject ? String(input.subject).trim() : null
    const scopedSubject = cleanSubject && ownerUserId ? `u:${ownerUserId}::${cleanSubject}` : cleanSubject
    const row = input.id
      ? await AiMemoryFacts.findOne({
          where: {
            id: input.id,
            ...(ownerUserId ? { owner_user_id: ownerUserId } : {}),
          },
        })
      : await AiMemoryFacts.findOne({
          where: {
            ...(ownerUserId ? { owner_user_id: ownerUserId } : {}),
            subject: scopedSubject,
            attribute: String(input.attribute || '').trim(),
          },
        })

    if (!row) {
      return {
        kind: 'fact',
        id: input.id || null,
        subject: input.subject || null,
        attribute: input.attribute || null,
        deleted: false,
      }
    }

    const fact = buildFactMemoryResult(row)
    await row.destroy()

    return {
      ...fact,
      deleted: true,
    }
  }

  throw new Error('Invalid memory kind. Expected "key-value" or "fact"')
}

export async function processAiMemoryAdd(input = {}, db = null) {
  const actor = input.actor
  requireAuthenticatedUser(actor)
  getRequiredMemoryModels(db)

  const text = String(input.text || '').trim()
  if (!text) {
    throw new Error('Memory text is required')
  }

  const config = readConfig()
  const { providerName, model } = getResolvedProviderForActor(actor, input.providerName, input.model, config)
  const sessionManager = new SessionManager({
    policy: getSessionPolicy(config),
  })
  const statusEvents = []

  const result = await runAgent(
    `Please remember and save this to durable memory. You must call set_memory or upsert_memory_fact before your final reply.\n\nMemory text:\n${text}`,
    {
      providerName,
      model,
      sessionManager,
      toolContext: actor,
      onStatus: (event) => statusEvents.push(event),
    },
  )

  const memoryWrites = result.session.toolTrace.filter((entry) => MEMORY_TOOL_NAMES.has(entry.name) && entry.succeeded)

  if (!memoryWrites.length) {
    throw new Error('AI did not save any memory entry from the provided text')
  }

  return {
    providerName,
    model,
    reply: result.content,
    memoryWrites,
    statusEvents,
    toolTrace: result.session.toolTrace,
  }
}

export async function getAiSession(sessionId, actor, db = null) {
  const loaded = await loadSession(sessionId, readConfig(), db, buildSessionAccess(actor))
  return buildSessionPayload(loaded.sessionManager, loaded.metadata)
}

export async function deleteAiSession(sessionId, actor, db = null) {
  return deleteSession(sessionId, readConfig(), db, buildSessionAccess(actor))
}

export async function deleteAiSessions(sessionIds, actor, db = null) {
  return deleteSessions(sessionIds, readConfig(), db, buildSessionAccess(actor))
}

export async function createAiSession(options = {}, actor, db = null) {
  requireAuthenticatedUser(actor)
  const config = readConfig()
  const { providerName, model } = getResolvedProviderForActor(actor, options.providerName, options.model, config)
  const title = options.title ? String(options.title).trim().slice(0, 120) : null
  const sessionManager = new SessionManager({
    policy: getSessionPolicy(config),
  })

  await saveSession(sessionManager, { providerName, model, title, ownerUserId: actor.id }, config, db, { ownerUserId: actor.id })

  return buildSessionPayload(sessionManager, { providerName, model, title, ownerUserId: actor.id })
}

export async function renameAiSession(sessionId, title, actor, db = null) {
  return renameSession(sessionId, title, readConfig(), db, buildSessionAccess(actor))
}

export async function suggestAiSessionTitle(sessionId, actor, db = null) {
  const config = readConfig()
  const loaded = await loadSession(sessionId, config, db, buildSessionAccess(actor))

  const { providerName, model } = getResolvedProviderForActor(
    actor,
    loaded.metadata.providerName,
    loaded.metadata.model,
    config,
  )
  const providerConfig = {
    ...getProviderConfig(providerName, config),
    model,
  }

  const exchanges = loaded.sessionManager.recent
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content)
    .slice(-20)

  if (exchanges.length === 0) {
    return { sessionId, suggestedTitle: null }
  }

  const conversationText = exchanges
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${String(m.content).slice(0, 200)}`)
    .join('\n')
    .slice(0, 2000)

  const suggested = await suggestTitleFromConversation(providerName, providerConfig, conversationText)
  return { sessionId, suggestedTitle: suggested }
}

export async function sendAiSessionMessage(sessionId, message, options = {}, actor, db = null) {
  const config = readConfig()
  const loaded = await loadSession(sessionId, config, db, buildSessionAccess(actor))
  const resolvedMessage = String(message || '').trim()

  if (!resolvedMessage) {
    throw new Error('Message is required')
  }

  const isFirstExchange = !loaded.metadata.title && loaded.sessionManager.recent.length === 0

  const { providerName, model } = getResolvedProviderForActor(
    actor,
    options.providerName || loaded.metadata.providerName,
    options.model || loaded.metadata.model,
    config,
  )

  const statusEvents = []
  const result = await runAgent(resolvedMessage, {
    providerName,
    model,
    sessionManager: loaded.sessionManager,
    toolContext: actor,
    onStatus: (event) => statusEvents.push(event),
  })

  let title = loaded.metadata.title || null

  if (isFirstExchange) {
    const providerConfig = { ...getProviderConfig(providerName, config), model }
    const suggested = await suggestSessionTitle(providerName, providerConfig, resolvedMessage, result.content)
    if (suggested) {
      title = suggested
      try {
        await renameSession(sessionId, title, config, db, buildSessionAccess(actor))
      } catch {
        // Non-critical — session is still saved below without the title column if DB is stale
      }
    }
  }

  await saveSession(
    result.session,
    { providerName, model, title, ownerUserId: loaded.metadata.ownerUserId || actor.id },
    config,
    db,
    { ownerUserId: loaded.metadata.ownerUserId || actor.id },
  )

  return {
    reply: result.content,
    providerName,
    model,
    statusEvents,
    session: buildSessionPayload(result.session, { providerName, model, title, ownerUserId: loaded.metadata.ownerUserId || actor.id }),
  }
}

export { isMissingSessionError }