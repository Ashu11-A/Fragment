import { z } from 'zod'
import { registerPayoutInput } from '../../src/schemas/admin'
import { payouts } from '../../src/services/payouts'
import { adminProcedure } from '../../src/trpc'

export const registerPayout = adminProcedure.input(registerPayoutInput).output(z.void()).mutation(({ ctx, input }) => payouts.register(input.userId, ctx.user.id, input.amount))
