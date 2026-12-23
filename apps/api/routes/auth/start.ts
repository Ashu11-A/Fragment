import { TRPCError } from '@trpc/server'
import type { FastifyInstance } from 'fastify'
import { accounts, cookieOptions } from '../../src/services/accounts'
import type { OAuthService, Purpose } from '../../src/types/account'

const FLOW_SECONDS = 10 * 60

/** Sends the browser to the service, to sign in or to link the service to the open session. */
export function start(app: FastifyInstance) {
	app.get<{ Params: { service: OAuthService, purpose: Purpose } }>('/auth/:service(^(?:discord|google)$)/:purpose(^(?:login|link)$)', async (request, reply) => {
		const { service, purpose } = request.params
		if (purpose === 'link' && !await accounts.authenticate(request.cookies.session)) {
			throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Entre na sua conta antes de vincular outro login.' })
		}
		const { address, flow } = accounts.start(service, purpose)
		return reply.setCookie('oauth', flow, { ...cookieOptions, path: '/auth', maxAge: FLOW_SECONDS }).redirect(address)
	})
}
