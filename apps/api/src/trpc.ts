import { initTRPC, TRPCError } from '@trpc/server'
import type { CreateFastifyContextOptions } from '@trpc/server/adapters/fastify'
import type {} from '@fastify/cookie'
import { Bot } from './database/entity/Bot'
import { botInput } from './schemas/bot'
import { accounts } from './services/accounts'

export async function createContext({ req }: Pick<CreateFastifyContextOptions, 'req'>) {
	return { session: await accounts.authenticate(req.cookies.session) }
}

const t = initTRPC.context<typeof createContext>().create({
	// Keeps the stack out of the answers.
	isDev: false,
	sse: {
		// The browser reconnects by itself with the last id. The new request checks the session and the owner again.
		maxDurationMs: 5 * 60_000,
		ping: { enabled: true, intervalMs: 15_000 },
		client: { reconnectAfterInactivityMs: 40_000 },
	},
	// The original message can have the text of a database query.
	errorFormatter: ({ shape, error }) => error.code === 'INTERNAL_SERVER_ERROR' ? { ...shape, message: 'Erro interno. Tente de novo.' } : shape,
})

export const createRouter = t.router

/** For whoever is signed in. */
export const userProcedure = t.procedure.use(({ ctx, next }) => {
	if (!ctx.session) throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Entre na sua conta para continuar.' })
	return next({ ctx: { session: ctx.session, user: ctx.session.user } })
})

export const adminProcedure = userProcedure.use(({ ctx, next }) => {
	if (!ctx.user.admin) throw new TRPCError({ code: 'FORBIDDEN', message: 'Só um administrador pode fazer isso.' })
	return next()
})

/** The only way to a route that receives the id of a bot. For whoever is not the owner nor an administrator, the bot does not exist. */
export const botProcedure = userProcedure.input(botInput).use(async ({ ctx, input, next }) => {
	const bot = await Bot.findOneBy({ id: input.id })
	if (!bot || (bot.userId !== ctx.user.id && !ctx.user.admin)) throw new TRPCError({ code: 'NOT_FOUND', message: 'Bot não encontrado.' })
	return next({ ctx: { bot } })
})
