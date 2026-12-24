import { TRPCError } from '@trpc/server'
import type { EntityManager } from 'typeorm'
import { Bot } from '../database/entity/Bot'
import { BotPlugin } from '../database/entity/BotPlugin'
import { Plan } from '../database/entity/Plan'
import { User } from '../database/entity/User'

/** The only answer to what the plan of an account allows. */
class Entitlements {
	/** Refuses one more bot above the limit. */
	async claimBot(manager: EntityManager, ownerId: number) {
		const plan = await this.lockPlan(manager, ownerId)
		if (plan.maxBots !== null && await manager.countBy(Bot, { userId: ownerId }) >= plan.maxBots) {
			throw new TRPCError({ code: 'FORBIDDEN', message: `O plano ${plan.name} permite até ${plan.maxBots} bot(s). Exclua um ou mude de plano.` })
		}
		return plan
	}

	/** Refuses one more plugin above the limit of the owner of the bot, whoever installs it. */
	async claimPlugin(manager: EntityManager, { id: botId, userId }: Bot) {
		const plan = await this.lockPlan(manager, userId)
		if (plan.maxPlugins !== null && await manager.countBy(BotPlugin, { botId }) >= plan.maxPlugins) {
			throw new TRPCError({ code: 'FORBIDDEN', message: `O plano ${plan.name} permite até ${plan.maxPlugins} plugin(s) por bot. Remova um ou mude de plano.` })
		}
	}

	/** The account stays locked until the transaction ends, so simultaneous requests are counted one by one. */
	private async lockPlan(manager: EntityManager, ownerId: number) {
		const { planId } = await manager.findOneOrFail(User, { where: { id: ownerId }, lock: { mode: 'pessimistic_write' } })
		return manager.findOneByOrFail(Plan, { id: planId })
	}
}

export const entitlements = new Entitlements()
