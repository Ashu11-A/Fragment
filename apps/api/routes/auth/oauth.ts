import type { FastifyInstance } from 'fastify'
import { accounts, LoginError } from '../../src/services/accounts'
import type { Purpose } from '../../src/types/account'
import { callback } from './callback'
import { start } from './start'

/** Login routes that the browser opens as pages, outside tRPC. They need `@fastify/cookie`. */
export async function oauth(app: FastifyInstance) {
	app.setErrorHandler<Error, { Params: { purpose?: Purpose } }>(async (error, request, reply) => {
		const code = error instanceof LoginError ? error.code : 'internal'
		if (code === 'internal' || code === 'unavailable') request.log.error(error)
		// The return of the service has the purpose only in the cookie.
		const purpose = request.params.purpose ?? accounts.purpose(request.cookies.oauth)
		// The cookie expires with the login, and then only the session tells a link apart. Without a session the account screen does not open.
		const opensAccount = code === 'expired'
			? await accounts.authenticate(request.cookies.session)
			: purpose === 'link' && code !== 'session'
		return reply.redirect(`${opensAccount ? '/account' : '/login'}?error=${code}`)
	})
	start(app)
	callback(app)
}
