import { Payout } from '../../src/database/entity/billing/Payout'
import { payoutsOutput } from '../../src/schemas/billing'
import { userProcedure } from '../../src/trpc'

/** What the user received for the Stripe sales, the newest first. */
export const payouts = userProcedure.output(payoutsOutput).query(({ ctx }) => Payout.find({ where: { userId: ctx.user.id }, order: { id: 'DESC' } }))
