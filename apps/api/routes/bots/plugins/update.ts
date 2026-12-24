import { z } from 'zod'
import { botPluginInput } from '../../../src/schemas/bot'
import { registry } from '../../../src/services/registry'
import { botProcedure } from '../../../src/trpc'

export const updatePlugin = botProcedure.input(botPluginInput).output(z.void()).mutation(({ ctx, input }) => registry.update(ctx.bot.id, input.plugin, input.version, input.variables))
