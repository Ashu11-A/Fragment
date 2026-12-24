import { z } from 'zod'
import { removePluginInput } from '../../../src/schemas/bot'
import { registry } from '../../../src/services/registry'
import { botProcedure } from '../../../src/trpc'

/** The tables and the variables stay for a later installation. */
export const removePlugin = botProcedure.input(removePluginInput).output(z.void()).mutation(({ ctx, input }) => registry.remove(ctx.bot.id, input.plugin))
