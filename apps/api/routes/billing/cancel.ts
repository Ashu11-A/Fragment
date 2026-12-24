import { z } from 'zod'
import { billing } from '../../src/services/billing'
import { userProcedure } from '../../src/trpc'

export const cancel = userProcedure.output(z.void()).mutation(({ ctx }) => billing.cancel(ctx.user.id))
