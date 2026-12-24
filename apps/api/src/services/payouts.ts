import { TRPCError } from '@trpc/server'
import type { EntityManager } from 'typeorm'
import { dataSource } from '../database/datasource'
import { Payout } from '../database/entity/billing/Payout'
import { Purchase } from '../database/entity/billing/Purchase'
import { User } from '../database/entity/User'

/** Part of the creator in a sale now. A partial refund lowers it in proportion, and a returned sale has none. */
const CURRENT_SHARE = "IF(status = 'paid', ROUND(share * (amount - refunded) / amount), 0)"
/** Below 0 when the money went back to the buyer after the payout. */
const OWED = `${CURRENT_SHARE} - settled`

/** What the platform owes to the creators. Only the Stripe sales: those of Mercado Pago go straight to the creator. */
class Payouts {
	/** The creators with something to receive or to deduct. */
	async balances() {
		const rows = await openSales(dataSource.manager)
			.innerJoin('purchase.plugin', 'plugin')
			.innerJoin('plugin.user', 'user')
			.select('user.id', 'id')
			.addSelect('user.name', 'name')
			.addSelect(`SUM(${OWED})`, 'balance')
			.groupBy('user.id')
			.orderBy('user.id')
			.getRawMany<{ id: number, name: string, balance: string }>()
		return rows.map(({ id, name, balance }) => ({ creator: { id, name }, balance: Number(balance) }))
	}

	/** What the platform owes to one creator, in cents. */
	async balance(creatorId: number) {
		const row = await openSales(dataSource.manager, creatorId).select(`SUM(${OWED})`, 'balance').getRawOne<{ balance: string | null }>()
		return Number(row?.balance ?? 0)
	}

	/** Saves that an administrator paid the balance seen on the screen, and closes the sales and the deductions in it. */
	async register(creatorId: number, adminId: number, amount: number) {
		// Each query has to see what another payout saved while this one waited for the lock.
		await dataSource.transaction('READ COMMITTED', async manager => {
			const creator = await manager.findOne(User, { where: { id: creatorId }, lock: { mode: 'pessimistic_write' } })
			if (!creator) throw new TRPCError({ code: 'NOT_FOUND', message: 'Criador não encontrado.' })
			// The lock keeps a notification from changing these sales until the end.
			const sales = await openSales(manager, creatorId)
				.select('purchase.id', 'id')
				.addSelect(OWED, 'owed')
				.setLock('pessimistic_write')
				.getRawMany<{ id: number, owed: string }>()
			const balance = sales.reduce((total, { owed }) => total + Number(owed), 0)
			if (balance !== amount) {
				throw new TRPCError({ code: 'CONFLICT', message: 'O saldo deste criador mudou. Recarregue a página e confira o valor antes de registrar o repasse.' })
			}
			const { id: payoutId } = await manager.save(Payout, { userId: creatorId, adminId, amount })
			// By id: a sale confirmed after the sum stays for the next payout.
			await manager.update(Purchase, sales.map(({ id }) => id), {
				settled: () => CURRENT_SHARE,
				payoutId: () => `COALESCE(payoutId, ${payoutId})`,
			})
		})
	}
}

/** The Stripe sales, of one creator or of all, whose part of the creator differs from what the payouts already counted. */
function openSales(manager: EntityManager, creatorId?: number) {
	const sales = manager.createQueryBuilder(Purchase, 'purchase').where(`service = 'stripe' AND ${CURRENT_SHARE} <> settled`)
	return creatorId ? sales.andWhere('pluginId IN (SELECT id FROM plugins WHERE userId = :creatorId)', { creatorId }) : sales
}

export const payouts = new Payouts()
