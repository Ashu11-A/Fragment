import cookie from '@fastify/cookie'
import { TRPCError } from '@trpc/server'
import { fastifyTRPCPlugin, type FastifyTRPCPluginOptions } from '@trpc/server/adapters/fastify'
import { getHTTPStatusCodeFromError } from '@trpc/server/http'
import fastify, { type FastifyError, type FastifyRequest } from 'fastify'
import { router, type AppRouter } from './routes'
import { oauth } from './routes/auth/oauth'
import { connect } from './routes/billing/connect'
import { notify } from './routes/billing/notify'
import { download } from './routes/plugins/download'
import { publish } from './routes/plugins/publish'
import { publishRuntime } from './routes/runtimes/publish'
import { config } from './src/config'
import { dashboard } from './src/dashboard'
import { dataSource, openDatabase } from './src/database/datasource'
import { gateway } from './src/gateway'
import { startBilling } from './src/jobs/billing'
import { startCleanup } from './src/jobs/cleanup'
import { rollouts } from './src/services/rollouts'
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

// For the routes outside tRPC. The messages of Fastify are in English, and those of the database can have the text of a query.
app.setErrorHandler<FastifyError | TRPCError>((error, request, reply) => {
	const status = error instanceof TRPCError ? getHTTPStatusCodeFromError(error) : error.statusCode ?? 500
	if (status >= 500) request.log.error(error)
	const refusal = error instanceof TRPCError ? error.message : 'O pedido não é válido.'
	return reply.code(status).send({ message: status >= 500 ? 'Erro interno. Tente de novo.' : refusal })
})

await app.register(cookie)
await app.register(oauth)
await app.register(connect)
await app.register(notify)
await app.register(gateway)
await app.register(publish)
await app.register(publishRuntime)
await app.register(download)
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
	await rollouts.start(app.log)
	startBilling(app.log)
	await app.listen({ host: config.host, port: config.port })
} catch (error) {
	fail(error)
}
