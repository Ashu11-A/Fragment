import cookie from '@fastify/cookie'
import { fastifyTRPCPlugin, type FastifyTRPCPluginOptions } from '@trpc/server/adapters/fastify'
import fastify, { type FastifyError, type FastifyRequest } from 'fastify'
import { router, type AppRouter } from './routes'
import { oauth } from './routes/auth/oauth'
import { config } from './src/config'
import { dashboard } from './src/dashboard'
import { dataSource, openDatabase } from './src/database/datasource'
import { gateway } from './src/gateway'
import { startCleanup } from './src/jobs/cleanup'
import { createContext } from './src/trpc'

const app = fastify({
	// A batch of tRPC calls has all their names in one parameter of the address.
	routerOptions: { maxParamLength: 5000 },
	// An open subscription never ends by itself, and the stop would wait for it.
	forceCloseConnections: true,
	logger: {
		serializers: {
			// Without the query: it has the OAuth code and the input of the tRPC routes.
			req: ({ method, url, ip }: FastifyRequest) => ({ method, url: url.split('?', 1)[0], remoteAddress: ip }),
			// Without the other fields: a database error carries the values of the query.
			err: ({ name, message, stack }: FastifyError) => ({ type: name, message, stack: stack ?? '' }),
		},
	},
})

// The default handler writes the whole address in the log, query included.
app.setNotFoundHandler((_request, reply) => reply.code(404).send({ message: 'Endereço não encontrado.' }))

await app.register(cookie)
await app.register(oauth)
await app.register(gateway)
await app.register(dashboard)
await app.register(fastifyTRPCPlugin, {
	prefix: '/trpc',
	trpcOptions: {
		router,
		createContext,
		onError: ({ error }) => {
			if (error.code === 'INTERNAL_SERVER_ERROR') app.log.error(error.cause ?? error)
		},
	},
} satisfies FastifyTRPCPluginOptions<AppRouter>)

async function stop() {
	await app.close()
	await dataSource.destroy()
	process.exit(0)
}

function fail(error: unknown) {
	app.log.fatal(error)
	process.exit(1)
}

process.once('SIGTERM', () => void stop().catch(fail))
process.once('SIGINT', () => void stop().catch(fail))

try {
	await openDatabase()
	startCleanup(app.log)
	await app.listen({ host: config.host, port: config.port })
} catch (error) {
	fail(error)
}
