import { z } from 'zod'
import { Bot } from '../../src/database/entity/Bot'
import { languageInput } from '../../src/schemas/bot'
import { fleet } from '../../src/services/fleet'
import { botProcedure } from '../../src/trpc'

export const setLanguage = botProcedure.input(languageInput).output(z.void()).mutation(async ({ ctx: { bot }, input }) => {
	await Bot.update(bot.id, { language: input.language })
	await fleet.sendSettings(bot.id)
})
