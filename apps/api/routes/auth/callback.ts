import type { FastifyInstance } from 'fastify'
import { accounts, cookieOptions, LoginError, SESSION_SECONDS } from '../../src/services/accounts'
import type { OAuthService } from '../../src/types/account'

/** Return of the service, for both purposes. */
export function callback(app: FastifyInstance) {
	app.get<{ Params: { service: OAuthService } }>('/auth/:service(^(?:discord|google)$)/callback', async (request, reply) => {
		const { service } = request.params
		reply.clearCookie('oauth', { path: '/auth' })
		const { purpose, profile } = await accounts.finish(service, request.cookies.oauth, request.query)
		if (purpose === 'link') {
			const session = await accounts.authenticate(request.cookies.session)
			if (!session) throw new LoginError('session')
			await accounts.link(session.userId, service, profile)
			return reply.redirect('/account')
		}
		const token = await accounts.login(service, profile, request.headers['user-agent'])
		return reply.setCookie('session', token, { ...cookieOptions, path: '/', maxAge: SESSION_SECONDS }).redirect('/')
	})
}
