import {
  authenticateUser,
  bootstrapAdmin,
  buildAuthCookie,
  buildLogoutCookie,
  getBootstrapStatus,
  registerUser,
  requireAuthenticatedUser,
  upgradeAuthenticatedUserToPower,
} from '../../services/auth-service.js'

function sendError(reply, error, fallbackMessage) {
  return reply.code(error?.statusCode || 400).send({
    ok: false,
    message: error instanceof Error ? error.message : fallbackMessage,
  })
}

export default async function authRoutes(fastify) {
  fastify.get('/bootstrap-status', async (request, reply) => {
    try {
      return {
        ok: true,
        data: await getBootstrapStatus(fastify.db),
      }
    } catch (error) {
      return sendError(reply, error, 'Failed to load bootstrap status')
    }
  })

  fastify.post('/bootstrap-admin', async (request, reply) => {
    try {
      const user = await bootstrapAdmin(request.body || {}, fastify.db)
      reply.header('Set-Cookie', buildAuthCookie(user))
      return reply.code(201).send({ ok: true, data: user })
    } catch (error) {
      return sendError(reply, error, 'Failed to bootstrap admin user')
    }
  })

  fastify.post('/register', async (request, reply) => {
    try {
      const user = await registerUser(request.body || {}, fastify.db)
      reply.header('Set-Cookie', buildAuthCookie(user))
      return reply.code(201).send({ ok: true, data: user })
    } catch (error) {
      return sendError(reply, error, 'Failed to register user')
    }
  })

  fastify.post('/login', async (request, reply) => {
    try {
      const user = await authenticateUser(request.body || {}, fastify.db)
      reply.header('Set-Cookie', buildAuthCookie(user))
      return { ok: true, data: user }
    } catch (error) {
      return sendError(reply, error, 'Failed to log in')
    }
  })

  fastify.post('/logout', async (request, reply) => {
    reply.header('Set-Cookie', buildLogoutCookie())
    return { ok: true }
  })

  fastify.get('/me', async (request, reply) => {
    try {
      return {
        ok: true,
        data: requireAuthenticatedUser(request.currentUser),
      }
    } catch (error) {
      return sendError(reply, error, 'Failed to load current user')
    }
  })

  fastify.post('/upgrade-to-power', async (request, reply) => {
    try {
      const user = await upgradeAuthenticatedUserToPower(request.currentUser, fastify.db)
      reply.header('Set-Cookie', buildAuthCookie(user))
      return {
        ok: true,
        data: user,
      }
    } catch (error) {
      return sendError(reply, error, 'Failed to upgrade user to power')
    }
  })
}