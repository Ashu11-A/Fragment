import { Bot } from '../../src/database/entity/Bot'
import { botsOutput } from '../../src/schemas/bot'
import { fleet } from '../../src/services/fleet'
import { userProcedure } from '../../src/trpc'

/** Bots of who asks, administrators included. */
export const list = userProcedure.output(botsOutput).query(async ({ ctx }) => {
	const bots = await Bot.find({ where: { userId: ctx.user.id }, order: { id: 'ASC' } })
	return bots.map(bot => ({ ...bot, online: fleet.isBotOnline(bot.id) }))
})
