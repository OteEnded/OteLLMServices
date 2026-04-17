import {
  createUser,
  listUsers,
  requireAdminUser,
  updateUser,
} from '../../services/auth-service.js'

async function attachUsage(rows, db) {
  const userIds = rows.map((row) => row.id)
  if (!userIds.length) {
    return rows
  }

  const [sessionCounts, memoryCounts, factCounts] = await Promise.all([
    db.AiSessions.findAll({
      attributes: ['owner_user_id', [db.sequelize.fn('COUNT', db.sequelize.col('session_id')), 'count']],
      where: { owner_user_id: userIds },
      group: ['owner_user_id'],
      raw: true,
    }),
    db.AiMemories.findAll({
      attributes: ['owner_user_id', [db.sequelize.fn('COUNT', db.sequelize.col('memory_key')), 'count']],
      where: { owner_user_id: userIds },
      group: ['owner_user_id'],
      raw: true,
    }),
    db.AiMemoryFacts.findAll({
      attributes: ['owner_user_id', [db.sequelize.fn('COUNT', db.sequelize.col('id')), 'count']],
      where: { owner_user_id: userIds },
      group: ['owner_user_id'],
      raw: true,
    }),
  ])

  const sessionMap = new Map(sessionCounts.map((row) => [Number(row.owner_user_id), Number(row.count)]))
  const memoryMap = new Map(memoryCounts.map((row) => [Number(row.owner_user_id), Number(row.count)]))
  const factMap = new Map(factCounts.map((row) => [Number(row.owner_user_id), Number(row.count)]))

  return rows.map((row) => ({
    ...row,
    usage: {
      sessionCount: sessionMap.get(row.id) || 0,
      memoryEntryCount: memoryMap.get(row.id) || 0,
      memoryFactCount: factMap.get(row.id) || 0,
    },
  }))
}

function sendError(reply, error, fallbackMessage) {
  return reply.code(error?.statusCode || 400).send({
    ok: false,
    message: error instanceof Error ? error.message : fallbackMessage,
  })
}

export default async function userRoutes(fastify) {
  fastify.get('/', async (request, reply) => {
    try {
      requireAdminUser(request.currentUser)
      const rows = await listUsers({
        search: request.query?.search,
        role: request.query?.role,
        isBlocked: request.query?.isBlocked,
        includeBlocked: request.query?.includeBlocked === 'true',
      }, fastify.db)
      return {
        ok: true,
        data: await attachUsage(rows, fastify.db),
      }
    } catch (error) {
      return sendError(reply, error, 'Failed to load users')
    }
  })

  fastify.post('/', async (request, reply) => {
    try {
      requireAdminUser(request.currentUser)
      return reply.code(201).send({
        ok: true,
        data: await createUser(request.body || {}, fastify.db),
      })
    } catch (error) {
      return sendError(reply, error, 'Failed to create user')
    }
  })

  fastify.patch('/:userId', async (request, reply) => {
    try {
      requireAdminUser(request.currentUser)
      const userId = Number(request.params?.userId)
      if (!Number.isInteger(userId) || userId <= 0) {
        throw new Error('Invalid user id')
      }
      return {
        ok: true,
        data: await updateUser(userId, request.body || {}, fastify.db),
      }
    } catch (error) {
      return sendError(reply, error, 'Failed to update user')
    }
  })
}