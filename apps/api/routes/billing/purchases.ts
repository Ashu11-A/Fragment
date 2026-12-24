import { IsNull, Not } from 'typeorm'
import { Purchase } from '../../src/database/entity/billing/Purchase'
import { purchasesOutput } from '../../src/schemas/billing'
import { userProcedure } from '../../src/trpc'

/** The plugins that the user paid for, the newest first. A checkout without a payment is not here. */
export const purchases = userProcedure.output(purchasesOutput).query(async ({ ctx }) => {
	const paid = await Purchase.find({ where: { userId: ctx.user.id, paidAt: Not(IsNull()) }, relations: { plugin: true }, order: { id: 'DESC' } })
	return paid.map(({ plugin, ...purchase }) => ({ ...purchase, plugin: plugin.key }))
})
