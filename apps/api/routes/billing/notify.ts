import type { FastifyInstance } from 'fastify'
import { billing } from '../../src/services/billing'
import type { PaymentService } from '../../src/types/billing'

/** Notifications of the payment services. A status outside 2xx makes the service send it again. */
export async function notify(app: FastifyInstance) {
	// The signature covers the exact bytes, whatever the type.
	app.removeAllContentTypeParsers()
	app.addContentTypeParser('*', { parseAs: 'buffer' }, (_request, body, done) => done(null, body))
	app.post<{ Params: { service: PaymentService }, Body: Buffer | undefined }>('/notifications/:service(^(?:stripe|mercadopago)$)', async ({ params, url, headers, body, log }, reply) => {
		const query = Object.fromEntries(new URLSearchParams(url.split('?')[1]))
		await billing.receive(params.service, { body: body ?? Buffer.alloc(0), headers, query }, log)
		return reply.code(204).send()
	})
}
