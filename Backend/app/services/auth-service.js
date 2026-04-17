import crypto from 'crypto'
import { Op } from 'sequelize'
import { loadConfig } from '../../lib/utility.js'

const AUTH_COOKIE_NAME = 'ai_llmservices_auth'
const DEFAULT_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7
const PASSWORD_HASH_VERSION = 'scrypt-v1'
const DEFAULT_DEV_USERS = [
  {
    name: 'System',
    username: 'system',
    password: 'system',
    role: 'admin',
    isBlocked: false,
  },
  {
    name: 'Admin',
    username: 'admin',
    password: 'admin',
    role: 'admin',
    isBlocked: false,
  },
]

function getUsersModel(db) {
  const Users = db?.Users || null
  if (!Users) {
    throw new Error('Users model is unavailable. Enable and configure the database in Backend/config.json.')
  }
  return Users
}

function normalizeText(value) {
  return String(value || '').trim()
}

function normalizeOptionalText(value) {
  const normalized = normalizeText(value)
  return normalized || null
}

function normalizeUsername(value) {
  const normalized = normalizeText(value).toLowerCase()
  if (!normalized) {
    throw new Error('username is required')
  }
  if (!/^[a-z0-9._-]{3,40}$/i.test(normalized)) {
    throw new Error('username must be 3-40 chars and use letters, numbers, dot, underscore, or hyphen')
  }
  return normalized
}

function normalizeRole(value) {
  const normalized = normalizeText(value).toLowerCase() || 'member'
  if (normalized === 'user') {
    return 'member'
  }
  if (normalized !== 'admin' && normalized !== 'power' && normalized !== 'member') {
    throw new Error('role must be admin, power, or member')
  }
  return normalized
}

function normalizePassword(value) {
  const normalized = String(value || '')
  if (normalized.length < 5) {
    throw new Error('password must be at least 5 characters')
  }
  return normalized
}

function canUseCustomAiModels(user) {
  return user?.role === 'admin' || user?.role === 'power'
}

function getAuthConfig() {
  const config = loadConfig()
  const authConfig = config.auth || {}
  return {
    sessionSecret:
      process.env.AUTH_SESSION_SECRET ||
      authConfig.sessionSecret ||
      'dev-only-internal-auth-secret',
    sessionTtlSeconds: Number(authConfig.sessionTtlSeconds) || DEFAULT_SESSION_TTL_SECONDS,
    cookieName: authConfig.cookieName || AUTH_COOKIE_NAME,
  }
}

function toBase64Url(value) {
  return Buffer.from(value)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

function fromBase64Url(value) {
  const normalized = String(value || '').replace(/-/g, '+').replace(/_/g, '/')
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4))
  return Buffer.from(`${normalized}${padding}`, 'base64').toString('utf8')
}

function signPayload(payload, secret) {
  return toBase64Url(crypto.createHmac('sha256', secret).update(payload).digest())
}

function parseCookies(cookieHeader) {
  const result = {}
  const raw = String(cookieHeader || '')
  for (const part of raw.split(';')) {
    const separatorIndex = part.indexOf('=')
    if (separatorIndex === -1) {
      continue
    }
    const key = part.slice(0, separatorIndex).trim()
    const value = part.slice(separatorIndex + 1).trim()
    if (key) {
      result[key] = decodeURIComponent(value)
    }
  }
  return result
}

function serializeCookie(name, value, maxAgeSeconds) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
  ]
  if (Number.isFinite(maxAgeSeconds)) {
    parts.push(`Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`)
  }
  return parts.join('; ')
}

function buildSessionTokenPayload(user) {
  const { sessionTtlSeconds } = getAuthConfig()
  const now = Math.floor(Date.now() / 1000)
  return {
    userId: user.id,
    exp: now + sessionTtlSeconds,
  }
}

function createSessionToken(user) {
  const authConfig = getAuthConfig()
  const payload = toBase64Url(JSON.stringify(buildSessionTokenPayload(user)))
  const signature = signPayload(payload, authConfig.sessionSecret)
  return `${payload}.${signature}`
}

function readSessionToken(token) {
  const authConfig = getAuthConfig()
  const [payload, signature] = String(token || '').split('.')
  if (!payload || !signature) {
    return null
  }
  const expected = signPayload(payload, authConfig.sessionSecret)
  if (signature !== expected) {
    return null
  }
  try {
    const decoded = JSON.parse(fromBase64Url(payload))
    if (!decoded?.userId || !decoded?.exp) {
      return null
    }
    if (decoded.exp < Math.floor(Date.now() / 1000)) {
      return null
    }
    return decoded
  } catch {
    return null
  }
}

function sanitizeUser(row, extra = {}) {
  if (!row) {
    return null
  }
  return {
    id: row.id,
    name: row.name,
    username: row.username,
    email: row.email || null,
    role: row.role,
    isBlocked: Boolean(row.is_blocked),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...extra,
  }
}

export function buildAuthCookie(user) {
  const { cookieName, sessionTtlSeconds } = getAuthConfig()
  return serializeCookie(cookieName, createSessionToken(user), sessionTtlSeconds)
}

export function buildLogoutCookie() {
  const { cookieName } = getAuthConfig()
  return serializeCookie(cookieName, '', 0)
}

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = await new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (error, result) => {
      if (error) reject(error)
      else resolve(result)
    })
  })
  return `${PASSWORD_HASH_VERSION}$${salt}$${Buffer.from(derived).toString('hex')}`
}

export async function verifyPassword(password, passwordHash) {
  const [version, salt, storedHash] = String(passwordHash || '').split('$')
  if (version !== PASSWORD_HASH_VERSION || !salt || !storedHash) {
    return false
  }
  const derived = await new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (error, result) => {
      if (error) reject(error)
      else resolve(result)
    })
  })
  return crypto.timingSafeEqual(Buffer.from(storedHash, 'hex'), Buffer.from(derived))
}

export async function getBootstrapStatus(db) {
  const Users = getUsersModel(db)
  const [userCount, adminCount] = await Promise.all([
    Users.count(),
    Users.count({ where: { role: 'admin' } }),
  ])
  return {
    hasUsers: userCount > 0,
    hasAdmin: adminCount > 0,
    userCount,
    adminCount,
  }
}

export async function bootstrapAdmin(input = {}, db) {
  const status = await getBootstrapStatus(db)
  if (status.hasUsers) {
    throw new Error('Bootstrap admin is only allowed when no users exist yet')
  }
  return createUser(
    {
      ...input,
      role: 'admin',
    },
    db,
  )
}

export async function createUser(input = {}, db) {
  const Users = getUsersModel(db)
  const name = normalizeText(input.name)
  const username = normalizeUsername(input.username)
  const password = normalizePassword(input.password)
  const email = normalizeOptionalText(input.email)
  const role = normalizeRole(input.role)
  const isBlocked = Boolean(input.isBlocked)

  if (!name) {
    throw new Error('name is required')
  }

  const existing = await Users.findOne({ where: { username } })
  if (existing) {
    throw new Error('username already exists')
  }

  const row = await Users.create({
    name,
    username,
    password_hash: await hashPassword(password),
    email,
    role,
    is_blocked: isBlocked,
  })

  return sanitizeUser(row)
}

export async function registerUser(input = {}, db) {
  return createUser(
    {
      name: input.name,
      username: input.username,
      password: input.password,
      email: input.email,
      role: 'member',
      isBlocked: false,
    },
    db,
  )
}

export async function ensureDefaultUsers(db) {
  const Users = getUsersModel(db)
  const ensuredUsers = []

  for (const input of DEFAULT_DEV_USERS) {
    const username = normalizeUsername(input.username)
    const row = await Users.findOne({ where: { username } })
    const payload = {
      name: normalizeText(input.name),
      username,
      password_hash: await hashPassword(normalizePassword(input.password)),
      email: normalizeOptionalText(input.email),
      role: normalizeRole(input.role),
      is_blocked: Boolean(input.isBlocked),
    }

    if (!row) {
      const created = await Users.create(payload)
      ensuredUsers.push(sanitizeUser(created))
      continue
    }

    await row.update(payload)
    ensuredUsers.push(sanitizeUser(row))
  }

  return ensuredUsers
}

export async function listUsers(filters = {}, db) {
  const Users = getUsersModel(db)
  const where = {}
  const search = normalizeText(filters.search)
  const role = normalizeText(filters.role).toLowerCase()
  const includeBlocked = filters.includeBlocked === true
  const onlyBlocked = filters.isBlocked === true || filters.isBlocked === 'true'

  if (role) {
    where.role = normalizeRole(role)
  }
  if (onlyBlocked) {
    where.is_blocked = true
  } else if (!includeBlocked) {
    where.is_blocked = false
  }
  if (search) {
    where[Op.or] = [
      { name: { [Op.iLike]: `%${search}%` } },
      { username: { [Op.iLike]: `%${search}%` } },
      { email: { [Op.iLike]: `%${search}%` } },
    ]
  }

  const rows = await Users.findAll({
    where,
    order: [['created_at', 'ASC']],
  })

  return rows.map((row) => sanitizeUser(row))
}

export async function updateUser(userId, input = {}, db) {
  const Users = getUsersModel(db)
  const row = await Users.findByPk(userId)
  if (!row) {
    throw new Error('User not found')
  }

  const updates = {}
  if (input.name !== undefined) {
    const name = normalizeText(input.name)
    if (!name) throw new Error('name cannot be empty')
    updates.name = name
  }
  if (input.email !== undefined) {
    updates.email = normalizeOptionalText(input.email)
  }
  if (input.role !== undefined) {
    updates.role = normalizeRole(input.role)
  }
  if (input.isBlocked !== undefined) {
    updates.is_blocked = Boolean(input.isBlocked)
  }
  if (input.password !== undefined) {
    updates.password_hash = await hashPassword(normalizePassword(input.password))
  }
  if (input.username !== undefined) {
    const nextUsername = normalizeUsername(input.username)
    const existing = await Users.findOne({ where: { username: nextUsername } })
    if (existing && existing.id !== row.id) {
      throw new Error('username already exists')
    }
    updates.username = nextUsername
  }

  await row.update(updates)
  return sanitizeUser(row)
}

export async function upgradeAuthenticatedUserToPower(user, db) {
  requireAuthenticatedUser(user)

  if (user.role === 'admin') {
    return user
  }

  if (user.role === 'power') {
    return user
  }

  const Users = getUsersModel(db)
  const row = await Users.findByPk(user.id)

  if (!row) {
    throw new Error('User not found')
  }

  if (row.is_blocked) {
    const error = new Error('This user is blocked')
    error.statusCode = 403
    throw error
  }

  if (row.role === 'admin' || row.role === 'power') {
    return sanitizeUser(row)
  }

  await row.update({ role: 'power' })
  return sanitizeUser(row)
}

export async function authenticateUser(input = {}, db) {
  const Users = getUsersModel(db)
  const username = normalizeUsername(input.username)
  const password = String(input.password || '')

  const row = await Users.findOne({ where: { username } })
  if (!row) {
    throw new Error('Invalid username or password')
  }

  const valid = await verifyPassword(password, row.password_hash)
  if (!valid) {
    throw new Error('Invalid username or password')
  }

  if (row.is_blocked) {
    throw new Error('This user is blocked')
  }

  return sanitizeUser(row)
}

export async function getRequestUser(request, db) {
  const authConfig = getAuthConfig()
  const cookies = parseCookies(request.headers?.cookie)
  const tokenPayload = readSessionToken(cookies[authConfig.cookieName])

  if (!tokenPayload?.userId) {
    return null
  }

  const Users = getUsersModel(db)
  const row = await Users.findByPk(tokenPayload.userId)
  if (!row || row.is_blocked) {
    return null
  }

  return sanitizeUser(row)
}

export function requireAuthenticatedUser(user) {
  if (!user) {
    const error = new Error('Authentication required')
    error.statusCode = 401
    throw error
  }
  return user
}

export function requireAdminUser(user) {
  requireAuthenticatedUser(user)
  if (user.role !== 'admin') {
    const error = new Error('Admin access required')
    error.statusCode = 403
    throw error
  }
  return user
}

export function requireAiModelAccessUser(user) {
  requireAuthenticatedUser(user)
  if (!canUseCustomAiModels(user)) {
    const error = new Error('Admin or power access required to choose AI provider/model settings')
    error.statusCode = 403
    throw error
  }
  return user
}

export function getOwnedUserFilter(actor, requestedOwnerUserId) {
  if (!actor) {
    throw new Error('Authentication required')
  }
  const requested = requestedOwnerUserId ? Number(requestedOwnerUserId) : null
  if (actor.role === 'admin') {
    return requested && Number.isInteger(requested) && requested > 0 ? requested : null
  }
  return actor.id
}

export function canSelectAiModels(user) {
  requireAuthenticatedUser(user)
  return canUseCustomAiModels(user)
}
