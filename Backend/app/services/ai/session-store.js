import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { fileURLToPath } from 'url'
import { getSessionStoreConfig, readConfig } from './config-store.js'
import { createSessionManagerFromData } from './session-manager.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const backendRoot = path.resolve(__dirname, '../../../')

export function getSessionDirectory(config = readConfig()) {
  const sessionStore = getSessionStoreConfig(config)

  if (path.isAbsolute(sessionStore.directory)) {
    return sessionStore.directory
  }

  return path.join(backendRoot, sessionStore.directory)
}

export function ensureSessionDirectory(config = readConfig()) {
  const directory = getSessionDirectory(config)
  fs.mkdirSync(directory, { recursive: true })
  return directory
}

export function createSessionId() {
  return crypto.randomUUID()
}

export function getSessionFilePath(sessionId, config = readConfig()) {
  return path.join(getSessionDirectory(config), `${sessionId}.json`)
}

export function getLastSessionFilePath(config = readConfig()) {
  return path.join(getSessionDirectory(config), 'last-session.txt')
}

function getAiSessionsModel(db) {
  return db?.AiSessions || null
}

function createMissingSessionError(sessionId) {
  const error = new Error(`Session not found: ${sessionId}`)
  error.code = 'ENOENT'
  return error
}

function buildPersistedSessionRecord(sessionManager, metadata = {}) {
  return {
    sessionId: sessionManager.sessionId,
    ownerUserId: metadata.ownerUserId || null,
    createdAt: sessionManager.createdAt,
    updatedAt: sessionManager.updatedAt,
    providerName: metadata.providerName || null,
    model: metadata.model || null,
    title: metadata.title || null,
    summary: metadata.persistSummary === false ? null : sessionManager.summary,
    recent: sessionManager.recent,
    toolTrace: sessionManager.toolTrace,
    policy: sessionManager.policy,
    systemPrompt: sessionManager.systemPrompt,
  }
}

function buildDbRowData(sessionManager, metadata = {}) {
  const record = buildPersistedSessionRecord(sessionManager, metadata)

  return {
    session_id: record.sessionId,
    owner_user_id: record.ownerUserId,
    provider_name: record.providerName,
    model: record.model,
    title: record.title,
    summary: record.summary,
    system_prompt: record.systemPrompt,
    recent: record.recent,
    tool_trace: record.toolTrace,
    policy: record.policy,
    created_at: record.createdAt,
    updated_at: record.updatedAt,
  }
}

function buildRecordFromDbRow(row) {
  if (!row) {
    return null
  }

  return {
    sessionId: row.session_id,
    ownerUserId: row.owner_user_id || null,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
    providerName: row.provider_name,
    model: row.model,
    title: row.title || null,
    summary: row.summary,
    recent: Array.isArray(row.recent) ? row.recent : [],
    toolTrace: Array.isArray(row.tool_trace) ? row.tool_trace : [],
    policy: row.policy || {},
    systemPrompt: row.system_prompt || null,
  }
}

function canAccessSessionRecord(record, access = {}) {
  if (!record) {
    return false
  }

  if (!Number.isInteger(access.ownerUserId) || access.ownerUserId <= 0) {
    return true
  }

  return Number(record.ownerUserId || 0) === access.ownerUserId
}

export async function saveSession(sessionManager, metadata = {}, config = readConfig(), db = null, access = {}) {
  const AiSessions = getAiSessionsModel(db)

  if (AiSessions) {
    if (!sessionManager.sessionId) {
      sessionManager.sessionId = createSessionId()
      if (!sessionManager.createdAt) {
        sessionManager.createdAt = new Date().toISOString()
      }
    }

    sessionManager.touch()
    const rowData = buildDbRowData(sessionManager, {
      ...metadata,
      ownerUserId: metadata.ownerUserId || access.ownerUserId || null,
      persistSummary: getSessionStoreConfig(config).persistSummary,
    })

    const existing = await AiSessions.findByPk(sessionManager.sessionId)

    if (existing) {
      await existing.update(rowData)
    } else {
      await AiSessions.create(rowData)
    }

    return buildRecordFromDbRow(rowData)
  }

  ensureSessionDirectory(config)

  if (!sessionManager.sessionId) {
    sessionManager.sessionId = createSessionId()
    if (!sessionManager.createdAt) {
      sessionManager.createdAt = new Date().toISOString()
    }
  }

  sessionManager.touch()
  const record = buildPersistedSessionRecord(sessionManager, {
    ...metadata,
    ownerUserId: metadata.ownerUserId || access.ownerUserId || null,
    persistSummary: getSessionStoreConfig(config).persistSummary,
  })

  fs.writeFileSync(
    getSessionFilePath(sessionManager.sessionId, config),
    `${JSON.stringify(record, null, 2)}\n`,
    'utf8',
  )
  fs.writeFileSync(getLastSessionFilePath(config), sessionManager.sessionId, 'utf8')

  return record
}

export async function renameSession(sessionId, title, config = readConfig(), db = null, access = {}) {
  const AiSessions = getAiSessionsModel(db)
  const cleanTitle = title ? String(title).trim().slice(0, 120) || null : null

  if (AiSessions) {
    const existing = await AiSessions.findOne({
      where: {
        session_id: sessionId,
        ...(access.ownerUserId ? { owner_user_id: access.ownerUserId } : {}),
      },
    })
    if (!existing) throw createMissingSessionError(sessionId)
    await existing.update({ title: cleanTitle })
    return { sessionId, title: cleanTitle }
  }

  const filePath = getSessionFilePath(sessionId, config)
  if (!fs.existsSync(filePath)) throw createMissingSessionError(sessionId)
  const record = JSON.parse(fs.readFileSync(filePath, 'utf8'))
  if (!canAccessSessionRecord(record, access)) throw createMissingSessionError(sessionId)
  record.title = cleanTitle
  fs.writeFileSync(filePath, `${JSON.stringify(record, null, 2)}\n`, 'utf8')
  return { sessionId, title: cleanTitle }
}

export function loadSessionRecord(sessionId, config = readConfig()) {
  return JSON.parse(fs.readFileSync(getSessionFilePath(sessionId, config), 'utf8'))
}

export async function deleteSession(sessionId, config = readConfig(), db = null, access = {}) {
  const AiSessions = getAiSessionsModel(db)

  if (AiSessions) {
    const existing = await AiSessions.findOne({
      where: {
        session_id: sessionId,
        ...(access.ownerUserId ? { owner_user_id: access.ownerUserId } : {}),
      },
    })

    if (!existing) {
      throw createMissingSessionError(sessionId)
    }

    await existing.destroy()

    return { sessionId, deleted: true }
  }

  const filePath = getSessionFilePath(sessionId, config)

  if (!fs.existsSync(filePath)) {
    throw createMissingSessionError(sessionId)
  }

  const record = JSON.parse(fs.readFileSync(filePath, 'utf8'))
  if (!canAccessSessionRecord(record, access)) {
    throw createMissingSessionError(sessionId)
  }

  fs.unlinkSync(filePath)

  const lastSessionPath = getLastSessionFilePath(config)
  if (fs.existsSync(lastSessionPath)) {
    const lastSessionId = fs.readFileSync(lastSessionPath, 'utf8').trim()

    if (lastSessionId === sessionId) {
      fs.writeFileSync(lastSessionPath, '', 'utf8')
    }
  }

  return { sessionId, deleted: true }
}

export async function deleteSessions(sessionIds, config = readConfig(), db = null, access = {}) {
  const uniqueSessionIds = Array.from(
    new Set(
      (Array.isArray(sessionIds) ? sessionIds : [])
        .map((sessionId) => String(sessionId || '').trim())
        .filter(Boolean),
    ),
  )

  if (!uniqueSessionIds.length) {
    throw new Error('At least one sessionId is required')
  }

  const AiSessions = getAiSessionsModel(db)

  if (AiSessions) {
    const existingRows = await AiSessions.findAll({
      where: {
        session_id: uniqueSessionIds,
        ...(access.ownerUserId ? { owner_user_id: access.ownerUserId } : {}),
      },
    })

    const deletedIds = existingRows.map((row) => row.session_id)
    const foundIds = new Set(deletedIds)
    const missingIds = uniqueSessionIds.filter((sessionId) => !foundIds.has(sessionId))

    if (existingRows.length) {
      await AiSessions.destroy({
        where: {
          session_id: deletedIds,
        },
      })
    }

    return {
      requestedIds: uniqueSessionIds,
      deletedIds,
      missingIds,
      deletedCount: deletedIds.length,
    }
  }

  const deletedIds = []
  const missingIds = []
  const lastSessionPath = getLastSessionFilePath(config)
  const lastSessionId = fs.existsSync(lastSessionPath)
    ? fs.readFileSync(lastSessionPath, 'utf8').trim()
    : ''

  for (const sessionId of uniqueSessionIds) {
    const filePath = getSessionFilePath(sessionId, config)

    if (!fs.existsSync(filePath)) {
      missingIds.push(sessionId)
      continue
    }

    const record = JSON.parse(fs.readFileSync(filePath, 'utf8'))
    if (!canAccessSessionRecord(record, access)) {
      missingIds.push(sessionId)
      continue
    }

    fs.unlinkSync(filePath)
    deletedIds.push(sessionId)
  }

  if (lastSessionId && deletedIds.includes(lastSessionId)) {
    fs.writeFileSync(lastSessionPath, '', 'utf8')
  }

  return {
    requestedIds: uniqueSessionIds,
    deletedIds,
    missingIds,
    deletedCount: deletedIds.length,
  }
}

export async function loadSession(sessionId, config = readConfig(), db = null, access = {}) {
  const AiSessions = getAiSessionsModel(db)
  const record = AiSessions
    ? buildRecordFromDbRow(await AiSessions.findOne({
        where: {
          session_id: sessionId,
          ...(access.ownerUserId ? { owner_user_id: access.ownerUserId } : {}),
        },
      }))
    : loadSessionRecord(sessionId, config)

  if (!record || !canAccessSessionRecord(record, access)) {
    throw createMissingSessionError(sessionId)
  }

  return {
    sessionManager: createSessionManagerFromData(record),
    metadata: {
      sessionId: record.sessionId,
      providerName: record.providerName,
      model: record.model,
      title: record.title || null,
      ownerUserId: record.ownerUserId || null,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    },
  }
}

export async function listSessions(config = readConfig(), db = null, access = {}) {
  const AiSessions = getAiSessionsModel(db)

  if (AiSessions) {
    const rows = await AiSessions.findAll({
      where: {
        ...(access.ownerUserId ? { owner_user_id: access.ownerUserId } : {}),
      },
      order: [['updated_at', 'DESC']],
    })

    return rows.map((row) => {
      const record = buildRecordFromDbRow(row)

      return {
        sessionId: record.sessionId,
        ownerUserId: record.ownerUserId || null,
        providerName: record.providerName,
        model: record.model,
        title: record.title || null,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        recentCount: record.recent?.length || 0,
        summaryPresent: Boolean(record.summary),
        toolTraceCount: record.toolTrace?.length || 0,
      }
    })
  }

  const directory = ensureSessionDirectory(config)

  return fs
    .readdirSync(directory)
    .filter((name) => name.endsWith('.json'))
    .map((name) => loadSessionRecord(path.basename(name, '.json'), config))
    .filter((record) => canAccessSessionRecord(record, access))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
    .map((record) => ({
      sessionId: record.sessionId,
      ownerUserId: record.ownerUserId || null,
      providerName: record.providerName,
      model: record.model,
      title: record.title || null,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      recentCount: record.recent?.length || 0,
      summaryPresent: Boolean(record.summary),
      toolTraceCount: record.toolTrace?.length || 0,
    }))
}