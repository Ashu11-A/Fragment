import { z } from 'zod'
import { capacity } from '../../src/services/capacity'
import { botProcedure } from '../../src/trpc'

export const start = botProcedure.output(z.void()).mutation(({ ctx }) => capacity.start(ctx.bot))
