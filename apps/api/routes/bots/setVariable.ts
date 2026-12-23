import { z } from 'zod'
import { Setting } from '../../src/database/entity/Setting'
import { variableInput } from '../../src/schemas/bot'
import { fleet } from '../../src/services/fleet'
import { vault } from '../../src/services/vault'
import { botProcedure } from '../../src/trpc'

/** Creates the variable or replaces its value. */
export const setVariable = botProcedure.input(variableInput).output(z.void()).mutation(async ({ ctx, input }) => {
	const botId = ctx.bot.id
	const { plugin, name, secret } = input
	const value = secret ? vault.encrypt(input.value) : input.value
	await Setting.upsert({ botId, plugin, name, secret, value }, ['botId', 'plugin', 'name'])
	await fleet.sendSettings(botId)
})
