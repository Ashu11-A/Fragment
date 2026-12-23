import { z } from 'zod'
import { fleet } from '../../src/services/fleet'
import { botProcedure } from '../../src/trpc'

export const start = botProcedure.output(z.void()).mutation(({ ctx }) => fleet.change({ id: ctx.bot.id }, { enabled: true }))
