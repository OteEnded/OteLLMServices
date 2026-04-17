import {
  deleteAiSessions,
  deleteAiMemoryEntry,
  createAiSession,
  deleteAiSession,
  getAiServiceMeta,
  listAiMemoryEntries,
  getAiProviderModels,
  getAiSession,
  isMissingSessionError,
  listAiSessions,
  processAiMemoryAdd,
  renameAiSession,
  sendAiSessionMessage,
  suggestAiSessionTitle,
  updateAiServiceConfig,
} from '../../services/ai-service.js'
import { requireAuthenticatedUser } from '../../services/auth-service.js'

function sendError(reply, error, fallbackMessage) {
  if (isMissingSessionError(error)) {
    return reply.code(404).send({ ok: false, message: 'Session not found' })
  }

  return reply.code(400).send({
    ok: false,
    message: error instanceof Error ? error.message : fallbackMessage,
  })
}

export default async function aiRoutes(fastify) {
  fastify.addHook('onRequest', async (request) => {
    const requestPath = String(request.raw?.url || '').split('?')[0]
    if (requestPath.endsWith('/api/ai/meta')) {
      return
    }
    requireAuthenticatedUser(request.currentUser)
  })

  fastify.get('/meta', async (request) => {
    return {
      ok: true,
      data: getAiServiceMeta(request.currentUser),
    }
  })

  fastify.get('/providers/:providerName/models', async (request, reply) => {
    try {
      return {
        ok: true,
        data: await getAiProviderModels(request.params.providerName, request.currentUser),
      }
    } catch (error) {
      return sendError(reply, error, 'Failed to load provider models')
    }
  })

  fastify.patch('/config', async (request, reply) => {
    try {
      const data = updateAiServiceConfig(request.body || {}, request.currentUser)
      return {
        ok: true,
        data,
      }
    } catch (error) {
      return sendError(reply, error, 'Failed to update AI service config')
    }
  })

  fastify.get('/memory', async (request, reply) => {
    try {
      return {
        ok: true,
        data: await listAiMemoryEntries(request.currentUser, fastify.db, request.query?.ownerUserId),
      }
    } catch (error) {
      return sendError(reply, error, 'Failed to load saved memory')
    }
  })

  fastify.post('/memory/process-add', async (request, reply) => {
    try {
      return {
        ok: true,
        data: await processAiMemoryAdd({ ...(request.body || {}), actor: request.currentUser }, fastify.db),
      }
    } catch (error) {
      return sendError(reply, error, 'Failed to add memory through AI processing')
    }
  })

  fastify.post('/memory/delete', async (request, reply) => {
    try {
      return {
        ok: true,
        data: await deleteAiMemoryEntry(request.currentUser, request.body || {}, fastify.db),
      }
    } catch (error) {
      return sendError(reply, error, 'Failed to delete memory entry')
    }
  })

  fastify.get('/sessions', async (request) => {
    return {
      ok: true,
      data: await listAiSessions(request.currentUser, fastify.db, request.query?.ownerUserId),
    }
  })

  fastify.post('/sessions/bulk-delete', async (request, reply) => {
    try {
      return {
        ok: true,
        data: await deleteAiSessions(request.body?.sessionIds, request.currentUser, fastify.db),
      }
    } catch (error) {
      return sendError(reply, error, 'Failed to delete selected sessions')
    }
  })

  fastify.post('/sessions', async (request, reply) => {
    try {
      const session = await createAiSession(request.body || {}, request.currentUser, fastify.db)
      return reply.code(201).send({
        ok: true,
        data: session,
      })
    } catch (error) {
      return sendError(reply, error, 'Failed to create session')
    }
  })

  fastify.get('/sessions/:sessionId', async (request, reply) => {
    try {
      return {
        ok: true,
        data: await getAiSession(request.params.sessionId, request.currentUser, fastify.db),
      }
    } catch (error) {
      return sendError(reply, error, 'Failed to load session')
    }
  })

  fastify.patch('/sessions/:sessionId', async (request, reply) => {
    try {
      const { title } = request.body || {}
      return {
        ok: true,
        data: await renameAiSession(request.params.sessionId, title, request.currentUser, fastify.db),
      }
    } catch (error) {
      return sendError(reply, error, 'Failed to rename session')
    }
  })

  fastify.delete('/sessions/:sessionId', async (request, reply) => {
    try {
      return {
        ok: true,
        data: await deleteAiSession(request.params.sessionId, request.currentUser, fastify.db),
      }
    } catch (error) {
      return sendError(reply, error, 'Failed to delete session')
    }
  })

  fastify.post('/sessions/:sessionId/suggest-title', async (request, reply) => {
    try {
      return {
        ok: true,
        data: await suggestAiSessionTitle(request.params.sessionId, request.currentUser, fastify.db),
      }
    } catch (error) {
      return sendError(reply, error, 'Failed to suggest session title')
    }
  })

  fastify.post('/sessions/:sessionId/messages', async (request, reply) => {
    try {
      const result = await sendAiSessionMessage(
        request.params.sessionId,
        request.body?.message,
        request.body || {},
        request.currentUser,
        fastify.db,
      )

      return {
        ok: true,
        data: result,
      }
    } catch (error) {
      return sendError(reply, error, 'Failed to process message')
    }
  })
}