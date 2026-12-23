import { z } from 'zod'
import { fleet } from '../../src/services/fleet'
import { botProcedure } from '../../src/trpc'

/** The new generation recreates the container. A stopped bot starts. */
export const restart = botProcedure.output(z.void()).mutation(({ ctx }) => fleet.change({ id: ctx.bot.id }, { enabled: true }))
