import { checkoutOutput, subscribeInput } from '../../src/schemas/billing'
import { billing } from '../../src/services/billing'
import { userProcedure } from '../../src/trpc'

export const subscribe = userProcedure.input(subscribeInput).output(checkoutOutput).mutation(async ({ ctx, input: { planId, service, payerEmail } }) => {
	return { url: await billing.subscribe(ctx.user.id, planId, service, payerEmail) }
})
