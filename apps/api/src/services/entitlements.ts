import { TRPCError } from '@trpc/server'
import type { EntityManager } from 'typeorm'
import { dataSource } from '../database/datasource'
import { Bot } from '../database/entity/Bot'
import { BotPlugin } from '../database/entity/BotPlugin'
import { Plan } from '../database/entity/Plan'
import { User } from '../database/entity/User'

/** Between two choices of memory. */
const MEMORY_STEP_MB = 512

/** The only answer to what the plan of an account allows. */
class Entitlements {
	/** The account stays locked until the transaction ends, so simultaneous requests are counted one by one. */
	async lockPlan(manager: EntityManager, ownerId: number) {
		const { planId } = await manager.findOneOrFail(User, { where: { id: ownerId }, lock: { mode: 'pessimistic_write' } })
		return manager.findOneByOrFail(Plan, { id: planId })
	}

	/** Refuses one more bot above the limits. Returns its memory: the chosen one or the one of the plan. */
	async claimBot(manager: EntityManager, ownerId: number, choice?: number) {
		const plan = await this.lockPlan(manager, ownerId)
		if (plan.maxBots !== null && await manager.countBy(Bot, { userId: ownerId }) >= plan.maxBots) {
			throw new TRPCError({ code: 'FORBIDDEN', message: `O plano ${plan.name} permite até ${plan.maxBots} bot(s). Exclua um ou mude de plano.` })
		}
		if (choice !== undefined) checkChoice(plan, choice)
		const memoryMb = choice ?? plan.memoryMb
		await this.checkTotal(manager, plan, ownerId, memoryMb)
		return memoryMb
	}

	/** Refuses to switch on a bot that is off when it passes the limits. The account has to be locked. */
	async checkStart(manager: EntityManager, plan: Plan, { userId, memoryMb }: Bot) {
		if (plan.maxBots !== null) {
			const excess = await manager.countBy(Bot, { userId, enabled: true }) + 1 - plan.maxBots
			if (excess > 0) {
				throw new TRPCError({ code: 'FORBIDDEN', message: `O plano ${plan.name} permite até ${plan.maxBots} bot(s) ligado(s). Desligue ${excess} para ligar este.` })
			}
		}
		await this.checkTotal(manager, plan, userId, memoryMb)
	}

	/** Refuses a new memory that the plan does not allow. The account has to be locked. */
	async checkMemory(manager: EntityManager, plan: Plan, bot: Bot, memoryMb: number) {
		checkChoice(plan, memoryMb)
		if (bot.enabled) await this.checkTotal(manager, plan, bot.userId, memoryMb - bot.memoryMb)
	}

	/** What each bot becomes in a plan. The first ones that fit stay on, so the order of `bots` is the priority. */
	fitBots(plan: Plan, bots: Bot[]) {
		let count = 0
		let usedMb = 0
		return bots.map(({ id, enabled, memoryMb: current }) => {
			const memoryMb = plan.maxMemoryMb === null ? plan.memoryMb : current
			const fits = count < (plan.maxBots ?? Infinity) && usedMb + memoryMb <= (plan.totalMemoryMb ?? Infinity)
			if (enabled && fits) {
				count++
				usedMb += memoryMb
			}
			return { id, memoryMb, isExcess: enabled && !fits }
		})
	}

	/** Choices and use of memory of an account, for the screens. Null when the plan has a fixed memory. */
	async memoryOf(ownerId: number) {
		const { plan } = await User.findOneOrFail({ where: { id: ownerId }, relations: { plan: true } })
		if (plan.maxMemoryMb === null || plan.totalMemoryMb === null) return null
		return {
			options: listOptions(plan.memoryMb, plan.maxMemoryMb),
			usedMb: await sumMemory(dataSource.manager, ownerId),
			totalMb: plan.totalMemoryMb,
		}
	}

	/** Refuses one more plugin above the limit of the owner of the bot, whoever installs it. */
	async claimPlugin(manager: EntityManager, { id: botId, userId }: Bot) {
		// The caller locked the bot, which is enough to count its plugins. Locking the account after the bot could deadlock with `Capacity`.
		const { plan } = await manager.findOneOrFail(User, { where: { id: userId }, relations: { plan: true } })
		if (plan.maxPlugins !== null && await manager.countBy(BotPlugin, { botId }) >= plan.maxPlugins) {
			throw new TRPCError({ code: 'FORBIDDEN', message: `O plano ${plan.name} permite até ${plan.maxPlugins} plugin(s) por bot. Remova um ou mude de plano.` })
		}
	}

	private async checkTotal(manager: EntityManager, { name, totalMemoryMb }: Plan, ownerId: number, addedMb: number) {
		if (totalMemoryMb === null) return
		const excess = await sumMemory(manager, ownerId) + addedMb - totalMemoryMb
		if (excess <= 0) return
		throw new TRPCError({ code: 'FORBIDDEN', message: `Os bots ligados passariam do total de ${totalMemoryMb} MB do plano ${name}. Libere ${excess} MB: desligue um bot ou diminua a memória dele.` })
	}
}

function listOptions(minimum: number, maximum: number) {
	return Array.from({ length: (maximum - minimum) / MEMORY_STEP_MB + 1 }, (_, index) => minimum + index * MEMORY_STEP_MB)
}

function checkChoice({ name, memoryMb: minimum, maxMemoryMb }: Plan, choice: number) {
	if (maxMemoryMb === null) throw new TRPCError({ code: 'FORBIDDEN', message: `A memória dos bots do plano ${name} é fixa em ${minimum} MB.` })
	if (listOptions(minimum, maxMemoryMb).includes(choice)) return
	throw new TRPCError({ code: 'BAD_REQUEST', message: `Escolha de ${minimum} a ${maxMemoryMb} MB de memória, de ${MEMORY_STEP_MB} em ${MEMORY_STEP_MB} MB.` })
}

/** Of the bots switched on. */
async function sumMemory(manager: EntityManager, userId: number) {
	return await manager.sum(Bot, 'memoryMb', { userId, enabled: true }) ?? 0
}

export const entitlements = new Entitlements()
