import { z } from 'zod'
import { botPluginInput } from '../../../src/schemas/bot'
import { registry } from '../../../src/services/registry'
import { botProcedure } from '../../../src/trpc'

export const installPlugin = botProcedure.input(botPluginInput).output(z.void()).mutation(({ ctx, input }) => registry.install(ctx.bot, input.plugin, input.version, input.variables))
