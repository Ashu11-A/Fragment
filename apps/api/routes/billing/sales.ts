import { IsNull, Not } from 'typeorm'
import { Purchase } from '../../src/database/entity/billing/Purchase'
import { salesOutput } from '../../src/schemas/billing'
import { payouts } from '../../src/services/payouts'
import { userProcedure } from '../../src/trpc'

/** The paid sales of the plugins that the user created, the newest first. The schema leaves the buyer out. */
export const sales = userProcedure.output(salesOutput).query(async ({ ctx }) => {
	const paid = await Purchase.find({ where: { plugin: { userId: ctx.user.id }, paidAt: Not(IsNull()) }, relations: { plugin: true }, order: { id: 'DESC' } })
	return {
		balance: await payouts.balance(ctx.user.id),
		sales: paid.map(({ plugin, ...sale }) => ({ ...sale, plugin: plugin.key, serviceFeeDeducted: sale.service === 'mercadopago' })),
	}
})
