import { subscriptionOutput } from '../../src/schemas/billing'
import { billing } from '../../src/services/billing'
import { userProcedure } from '../../src/trpc'

export const subscription = userProcedure.output(subscriptionOutput).query(({ ctx }) => billing.findSubscription(ctx.user.id))
