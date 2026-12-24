import fastifyStatic from '@fastify/static'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { config } from './config'

/** First folder of the addresses that are never a screen. `assets` is where Vite writes the built files. */
const reserved = new Set(['trpc', 'auth', 'gateway', 'publish', 'files', 'notifications', 'assets'])

/** The built dashboard. The list of files is read at the start: a new build needs a restart. */
export async function dashboard(app: FastifyInstance) {
	if (!existsSync(join(config.dashboardPath, 'index.html'))) {
		app.log.warn(`Sem o painel em ${config.dashboardPath}: a API responde só às suas rotas.`)
		return
	}
	await app.register(fastifyStatic, { root: config.dashboardPath, wildcard: false })
	// The screens exist only in the router of the dashboard, which also shows the unknown ones.
	app.get<{ Params: { '*': string } }>('/*', (request, reply) => {
		const [folder = ''] = request.params['*'].split('/')
		if (reserved.has(folder)) return reply.callNotFound()
		return reply.sendFile('index.html')
	})
}
