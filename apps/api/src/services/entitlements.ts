import { TRPCError } from '@trpc/server'
import type { EntityManager } from 'typeorm'
import { dataSource } from '../database/datasource'
import { Purchase } from '../database/entity/billing/Purchase'
import { Bot } from '../database/entity/Bot'
import { BotPlugin } from '../database/entity/BotPlugin'
import { Plan } from '../database/entity/Plan'
import type { Plugin } from '../database/entity/Plugin'
import { User } from '../database/entity/User'

/** Between two choices of memory. */
const MEMORY_STEP_MB = 512

const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })

/** The only answer to what an account can do, by its plan and by what it bought. */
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

	/** Refuses a paid plugin that the owner of the bot did not buy, and a free one above the limit of the plan, whoever installs it. */
	async claimPlugin(manager: EntityManager, { id: botId, userId }: Bot, plugin: Plugin) {
		const plan = await this.lockPlan(manager, userId)
		if (plugin.price) {
			if (await this.ownsPlugin(manager, userId, plugin)) return
			throw new TRPCError({ code: 'FORBIDDEN', message: `O plugin "${plugin.key}" é pago, e a conta dona do bot não o comprou.` })
		}
		if (plan.maxPlugins !== null && await manager.countBy(BotPlugin, { botId, plugin: { price: 0 } }) >= plan.maxPlugins) {
			throw new TRPCError({ code: 'FORBIDDEN', message: `O plano ${plan.name} permite até ${plan.maxPlugins} plugin(s) gratuito(s) por bot. Remova um ou mude de plano.` })
		}
	}

	/** Whether an account can install a plugin: it is free, the account created it or has a confirmed purchase. */
	async ownsPlugin(manager: EntityManager, userId: number, { id: pluginId, userId: creatorId, price }: Plugin) {
		return !price || creatorId === userId || manager.existsBy(Purchase, { userId, pluginId, status: 'paid' })
	}

	private async checkTotal(manager: EntityManager, { name, totalMemoryMb }: Plan, ownerId: number, addedMb: number) {
		if (totalMemoryMb === null) return
		const excess = await sumMemory(manager, ownerId) + addedMb - totalMemoryMb
		if (excess <= 0) return
		throw new TRPCError({ code: 'FORBIDDEN', message: `Os bots ligados passariam do total de ${formatMemory(totalMemoryMb)} do plano ${name}. Libere ${formatMemory(excess)}: desligue um bot ou diminua a memória dele.` })
	}
}

function listOptions(minimum: number, maximum: number) {
	return Array.from({ length: (maximum - minimum) / MEMORY_STEP_MB + 1 }, (_, index) => minimum + index * MEMORY_STEP_MB)
}

function checkChoice({ name, memoryMb: minimum, maxMemoryMb }: Plan, choice: number) {
	if (maxMemoryMb === null) throw new TRPCError({ code: 'FORBIDDEN', message: `A memória dos bots do plano ${name} é fixa em ${formatMemory(minimum)}.` })
	if (listOptions(minimum, maxMemoryMb).includes(choice)) return
	throw new TRPCError({ code: 'BAD_REQUEST', message: `Escolha de ${formatMemory(minimum)} a ${formatMemory(maxMemoryMb)} de memória, de ${formatMemory(MEMORY_STEP_MB)} em ${formatMemory(MEMORY_STEP_MB)}.` })
}

/** The same text as in the dashboard. */
function formatMemory(memoryMb: number) {
	return memoryMb < 1024 ? `${memoryMb} MB` : `${decimal.format(memoryMb / 1024)} GB`
}

/** Of the bots switched on. */
async function sumMemory(manager: EntityManager, userId: number) {
	return await manager.sum(Bot, 'memoryMb', { userId, enabled: true }) ?? 0
}

export const entitlements = new Entitlements()
