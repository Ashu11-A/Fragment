import { z } from 'zod'
import { capacity } from '../../src/services/capacity'
import { botProcedure } from '../../src/trpc'

/** The new generation recreates the container. A stopped bot starts. */
export const restart = botProcedure.output(z.void()).mutation(({ ctx }) => capacity.start(ctx.bot))
