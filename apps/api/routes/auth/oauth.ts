import type { FastifyInstance } from 'fastify'
import { accounts, LoginError } from '../../src/services/accounts'
import type { Purpose } from '../../src/types/account'
import { callback } from './callback'
import { start } from './start'

/** Login routes that the browser opens as pages, outside tRPC. They need `@fastify/cookie`. */
export async function oauth(app: FastifyInstance) {
	app.setErrorHandler<Error, { Params: { purpose?: Purpose } }>((error, request, reply) => {
		const code = error instanceof LoginError ? error.code : 'internal'
		if (code === 'internal' || code === 'unavailable') request.log.error(error)
		// The return of the service has the purpose only in the cookie.
		const purpose = request.params.purpose ?? accounts.purpose(request.cookies.oauth)
		// Without a session the account screen does not open.
		return reply.redirect(`${purpose === 'link' && code !== 'session' ? '/account' : '/login'}?error=${code}`)
	})
	start(app)
	callback(app)
}
