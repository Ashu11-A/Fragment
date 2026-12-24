import { z } from 'zod'
import { variableInput } from '../../src/schemas/bot'
import { fleet } from '../../src/services/fleet'
import { registry } from '../../src/services/registry'
import { botProcedure } from '../../src/trpc'

/** Creates the variable or replaces its value. */
export const setVariable = botProcedure.input(variableInput).output(z.void()).mutation(async ({ ctx: { bot }, input }) => {
	await registry.saveVariable(bot.id, input.plugin, input.name, input.value)
	await fleet.sendSettings(bot.id)
})
