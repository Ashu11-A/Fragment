import { TRPCError } from '@trpc/server'
import type { EntityManager } from 'typeorm'
import { dataSource } from '../database/datasource'
import { Bot } from '../database/entity/Bot'
import { Plan } from '../database/entity/Plan'
import { User } from '../database/entity/User'
import { entitlements } from './entitlements'
import { fleet } from './fleet'

/** Changes in what the bots of an account use, checked and saved with the account locked. */
class Capacity {
	/** Also recreates the container of a bot already on, which uses nothing more. */
	async start(bot: Bot) {
		await this.changeBot(bot, async (manager, plan, current) => {
			if (!current.enabled) await entitlements.checkStart(manager, plan, current)
			return { enabled: true }
		})
	}

	async setMemory(bot: Bot, memoryMb: number) {
		await this.changeBot(bot, async (manager, plan, current) => {
			await entitlements.checkMemory(manager, plan, current, memoryMb)
			if (memoryMb > current.memoryMb) await fleet.claimMemory(manager, current.nodeId, memoryMb - current.memoryMb)
			return { memoryMb }
		})
	}

	async changePlan(userId: number, planId: string) {
		const announce = await dataSource.transaction('READ COMMITTED', manager => this.movePlan(manager, userId, planId))
		await announce()
	}

	/**
	 * Every bot takes the memory and CPU of the new plan. The oldest ones that fit stay on, and the others are only switched off.
	 * Returns what tells the nodes, to call after the commit.
	 */
	async movePlan(manager: EntityManager, userId: number, planId: string) {
		// Also locks the account.
		const { affected } = await manager.update(User, userId, { planId })
		if (!affected) throw new TRPCError({ code: 'NOT_FOUND', message: 'Usuário não encontrado.' })
		const plan = await manager.findOneByOrFail(Plan, { id: planId })
		const bots = entitlements.fitBots(plan, await manager.find(Bot, { where: { userId }, order: { createdAt: 'ASC', id: 'ASC' } }))
		for (const { id, memoryMb, isExcess } of bots) {
			// `enabled` is saved only to switch off: a stop does not wait for the lock.
			await manager.update(Bot, id, { memoryMb, ...(isExcess && { enabled: false }), generation: () => 'generation + 1' })
		}
		return async () => {
			const at = new Date().toISOString()
			for (const { id } of bots.filter(({ isExcess }) => isExcess)) {
				await fleet.record(id, { at, level: 'warn', plugin: null, message: `O bot foi desligado porque passou dos limites do novo plano, o ${plan.name}.` })
			}
			for (const { id } of bots) await fleet.apply(id)
		}
	}

	private async changeBot({ id, userId }: Bot, edit: (manager: EntityManager, plan: Plan, current: Bot) => Promise<{ enabled: boolean } | { memoryMb: number }>) {
		// Each query has to see what another request saved while this one waited for the lock.
		await dataSource.transaction('READ COMMITTED', async manager => {
			const plan = await entitlements.lockPlan(manager, userId)
			const current = await manager.findOneBy(Bot, { id })
			// Deleted while this waited for the lock.
			if (!current) throw new TRPCError({ code: 'NOT_FOUND', message: 'Bot não encontrado.' })
			await manager.update(Bot, id, { ...await edit(manager, plan, current), generation: () => 'generation + 1' })
		})
		await fleet.apply(id)
	}
}

export const capacity = new Capacity()
