import { Payout } from '../../src/database/entity/billing/Payout'
import { payoutsOutput } from '../../src/schemas/admin'
import { adminProcedure } from '../../src/trpc'

/** The newest first. */
export const payouts = adminProcedure.output(payoutsOutput).query(async () => {
	const registered = await Payout.find({ relations: { user: true, admin: true }, order: { id: 'DESC' } })
	return registered.map(({ user: creator, ...payout }) => ({ ...payout, creator }))
})
