import { z } from 'zod'
import { fleet } from '../../src/services/fleet'
import { botProcedure } from '../../src/trpc'

/** Also deletes the data of the bot. */
export const remove = botProcedure.output(z.void()).mutation(({ ctx }) => fleet.remove(ctx.bot))
