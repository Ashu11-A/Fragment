import type { FastifyInstance } from 'fastify'
import { accounts, cookieOptions, LoginError } from '../../src/services/accounts'
import { sellers } from '../../src/services/sellers'

const FLOW_SECONDS = 10 * 60
const PATH = '/auth/mercadopago'

/** Pages that connect the Mercado Pago account of a creator, outside tRPC. They need `@fastify/cookie`. */
export async function connect(app: FastifyInstance) {
	if (!sellers) return
	const service = sellers

	app.setErrorHandler<Error>((error, request, reply) => {
		const code = error instanceof LoginError ? error.code : 'internal'
		if (code === 'internal' || code === 'unavailable') request.log.error(error)
		// Without a session the publishing screen does not open.
		return reply.redirect(`${code === 'session' ? '/login' : '/publishing'}?error=${code}`)
	})

	app.get(`${PATH}/connect`, async (request, reply) => {
		const { address, flow } = service.start(await authenticate(request.cookies.session))
		return reply.setCookie('connection', flow, { ...cookieOptions, path: PATH, maxAge: FLOW_SECONDS }).redirect(address)
	})

	app.get(`${PATH}/callback`, async (request, reply) => {
		reply.clearCookie('connection', { path: PATH })
		await service.finish(await authenticate(request.cookies.session), request.cookies.connection, request.query)
		return reply.redirect('/publishing')
	})
}

async function authenticate(token: string | undefined) {
	const session = await accounts.authenticate(token)
	if (!session) throw new LoginError('session')
	return session
}
