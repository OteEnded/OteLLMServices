import authRoutes from './auth.route.js'
import aiRoutes from './ai.route.js'
import exampleItemRoutes from './template-item.route.js'
import userRoutes from './user.route.js'
import { getRequestUser } from '../../services/auth-service.js'

export default async function (fastify) {
  fastify.decorateRequest('currentUser', null)

  fastify.addHook('onRequest', async (request) => {
    request.currentUser = await getRequestUser(request, fastify.db)
  })


  fastify.get('/health', async () => {
    return {
      ok: true,
      service: 'FullStack Template API',
      timestamp: new Date().toISOString()
    }
  })

  fastify.get('/template/meta', async () => {
    const dbEnabled = fastify.config?.database?.enabled !== false

    return {
      ok: true,
      data: {
        name: 'FullStack Template',
        frontend: 'React + Vite',
        backend: 'Fastify + Sequelize',
        databaseEnabled: dbEnabled,
        notes: [
          'Use this workspace as a starting point for a new full-stack project.',
          'Replace the example item feature with your own domain models and routes.',
          'When database.enabled is false, API routes still boot but DB-backed features return setup guidance.',
        ],
      },
    }
  })

  await fastify.register(authRoutes, { prefix: '/auth' })
  await fastify.register(aiRoutes, { prefix: '/ai' })
  await fastify.register(userRoutes, { prefix: '/users' })
  await fastify.register(exampleItemRoutes, { prefix: '/template-items' })

  // Future: Add other API routes here
  // await fastify.register(otherRoutes, { prefix: '/other' })
}
