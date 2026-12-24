import { buyInput, checkoutOutput } from '../../src/schemas/billing'
import { billing } from '../../src/services/billing'
import { userProcedure } from '../../src/trpc'

export const buy = userProcedure.input(buyInput).output(checkoutOutput).mutation(async ({ ctx, input: { key, service } }) => {
	return { url: await billing.buy(ctx.user.id, key, service) }
})
