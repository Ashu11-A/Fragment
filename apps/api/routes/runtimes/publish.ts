import { TRPCError } from '@trpc/server'
import type { FastifyInstance } from 'fastify'
import { Runtime } from '../../src/database/entity/Runtime'
import { publishRuntimeInput } from '../../src/schemas/runtime'
import { keys } from '../../src/services/keys'

/** Registration of a bot version by the CI. It serves no bot until an administrator promotes it. */
export async function publishRuntime(app: FastifyInstance) {
	app.post('/publish/runtimes', async ({ headers, body }) => {
		await keys.authenticate(headers.authorization, 'runtime:publish')
		const { data } = publishRuntimeInput.safeParse(body)
		if (!data) {
			throw new TRPCError({ code: 'BAD_REQUEST', message: 'Envie "image" com o digest (<imagem>@sha256:<64 dígitos>) e "sdk" com a versão do SDK (1.2.3).' })
		}
		const { id } = await Runtime.save({ ...data })
		return { id }
	})
}
