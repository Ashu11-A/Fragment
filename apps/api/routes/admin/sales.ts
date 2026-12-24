import { IsNull, Not } from 'typeorm'
import { Purchase } from '../../src/database/entity/billing/Purchase'
import { salesInput, salesOutput } from '../../src/schemas/admin'
import { adminProcedure } from '../../src/trpc'

const PAGE_SIZE = 50

/** The paid sales of every creator, the newest first. */
export const sales = adminProcedure.input(salesInput).output(salesOutput).query(async ({ input: { page } }) => {
	const [paid, total] = await Purchase.findAndCount({
		where: { paidAt: Not(IsNull()) },
		relations: { user: true, plugin: { user: true } },
		order: { id: 'DESC' },
		skip: (page - 1) * PAGE_SIZE,
		take: PAGE_SIZE,
	})
	return {
		sales: paid.map(({ user: buyer, plugin: { key, user: creator }, ...sale }) => ({ ...sale, plugin: key, creator, buyer })),
		total,
		pageSize: PAGE_SIZE,
	}
})
