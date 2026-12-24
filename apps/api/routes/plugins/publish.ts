import { TRPCError } from '@trpc/server'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { accounts } from '../../src/services/accounts'
import { keys } from '../../src/services/keys'
import { registry } from '../../src/services/registry'

const MAX_FILE_BYTES = 8 * 1024 * 1024
/** Room for the rest of the form. */
const MAX_BODY_BYTES = MAX_FILE_BYTES + 64 * 1024

/** Submission of a plugin by the panel, with the session, or by the CLI, with a key. It needs `@fastify/cookie`. */
export async function publish(app: FastifyInstance) {
	app.addContentTypeParser('multipart/form-data', { parseAs: 'buffer', bodyLimit: MAX_BODY_BYTES }, (_request, body, done) => done(null, body))
	app.post('/publish/plugins', {
		bodyLimit: MAX_BODY_BYTES,
		errorHandler: error => {
			if (error.code === 'FST_ERR_CTP_BODY_TOO_LARGE') throw tooLarge()
			throw error
		},
	}, async request => {
		const user = await authenticate(request)
		return registry.submit(user.id, await readFile(request))
	})
}

async function authenticate({ headers, cookies }: FastifyRequest) {
	if (headers.authorization) return keys.authenticate(headers.authorization, 'plugins:publish')
	const session = await accounts.authenticate(cookies.session)
	if (session) return session.user
	throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Entre na sua conta ou use uma chave para enviar um plugin.' })
}

async function readFile({ headers, body }: FastifyRequest) {
	const form = body instanceof Buffer && await new Response(body, { headers: { 'content-type': headers['content-type']! } }).formData().catch(() => null)
	const file = form && form.get('file')
	if (!(file instanceof Blob) || !file.size) {
		throw new TRPCError({ code: 'BAD_REQUEST', message: 'Envie o arquivo .js do plugin no campo "file" de um formulário multipart.' })
	}
	if (file.size > MAX_FILE_BYTES) throw tooLarge()
	return Buffer.from(await file.arrayBuffer())
}

function tooLarge() {
	return new TRPCError({ code: 'PAYLOAD_TOO_LARGE', message: 'O arquivo passa do limite de 8 MB (8.388.608 bytes).' })
}
