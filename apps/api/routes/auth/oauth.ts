import { TRPCError } from '@trpc/server'
import { getHTTPStatusCodeFromError } from '@trpc/server/http'
import type { FastifyInstance } from 'fastify'
import { callback } from './callback'
import { start } from './start'

/** Login routes that the browser opens as pages, outside tRPC. They need `@fastify/cookie`. */
export async function oauth(app: FastifyInstance) {
	app.setErrorHandler((error, request, reply) => {
		const isKnown = error instanceof TRPCError
		const status = isKnown ? getHTTPStatusCodeFromError(error) : 500
		if (status >= 500) request.log.error(isKnown ? error.cause : error)
		return reply.code(status).send({ message: isKnown ? error.message : 'Erro interno. Tente de novo.' })
	})
	start(app)
	callback(app)
}
