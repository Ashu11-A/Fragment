import type { FastifyBaseLogger } from 'fastify'
import { Not } from 'typeorm'
import { dataSource } from '../database/datasource'
import { Bot } from '../database/entity/Bot'
import { Rollout } from '../database/entity/Rollout'
import { Runtime } from '../database/entity/Runtime'
import { fleet } from './fleet'

const FIRST_BATCH = 1
/** Part of the connected bots in each batch after the first one. */
const BATCH_SHARE = 0.2
/** Time without a failure between a batch that started and the next one. */
const WATCH_MS = 60_000
/** Time for the bots of a batch to confirm their start, and for the ones that are restarting to come back. */
const START_LIMIT_MS = 10 * 60_000
const POLL_MS = 1000

/** Releases a bot version in batches. The state is in the database, where the `Fleet` stops the rollout when a moved bot fails. */
class Rollouts {
	private log!: FastifyBaseLogger
	private waits = { watch: WATCH_MS, start: START_LIMIT_MS, poll: POLL_MS }

	/** Continues the rollout that the last stop of the API interrupted. Only tests shorten the waits. */
	async start(log: FastifyBaseLogger, waits = this.waits) {
		this.log = log
		this.waits = waits
		const rollout = await Rollout.findOneBy({ state: 'running' })
		if (!rollout) return
		// No node is connected yet. Without this time to come back, no bot would be left to move and the rollout would finish.
		void Bun.sleep(waits.watch).then(() => this.run(rollout.id))
	}

	/** Starts the rollout of a version in place of the current one. */
	async promote(runtimeId: number) {
		const { remaining } = await this.findBots(runtimeId)
		const { id } = await dataSource.transaction('READ COMMITTED', async manager => {
			await manager.createQueryBuilder().delete().from(Rollout).execute()
			// The version that a bot already confirmed is the one it returns to from now on.
			await manager.update(Bot, { runtimePending: false, runtimeId: Not(runtimeId) }, { previousRuntimeId: null })
			return manager.save(Rollout, { runtimeId, total: remaining.length })
		})
		void this.run(id)
	}

	/** Ends when the rollout finishes, stops or is replaced. */
	private async run(id: number) {
		let isRunning = true
		while (isRunning) {
			try {
				isRunning = await this.advance(id)
			} catch (error) {
				this.log.error(error)
				await Bun.sleep(this.waits.poll)
			}
		}
	}

	/** Waits for the batch already sent and sends the next one. False when there is nothing left to do. */
	private async advance(id: number) {
		if (await Rollout.existsBy({ id, moved: Not(0) })) {
			if (!await this.waitBatch(id)) return false
			await Bun.sleep(this.waits.watch)
		}
		const next = await this.waitBots(id)
		if (!next) return false
		const { rollout, connected, remaining, ready } = next
		if (!ready.length) {
			await this.finish(id)
			return false
		}
		await Rollout.update(id, { total: rollout.moved + remaining.length })
		const size = rollout.moved ? Math.ceil(connected.length * BATCH_SHARE) : FIRST_BATCH
		for (const bot of ready.slice(0, size)) {
			if (await this.move(id, bot.id)) await fleet.apply(bot.id)
		}
		return true
	}

	/** Whether every bot of the batch confirmed its start. One that its owner stopped or removed is not waited for. */
	private async waitBatch(id: number) {
		const limit = Date.now() + this.waits.start
		for (;;) {
			const rollout = await findRunning(id)
			if (!rollout) return false
			const pending = await Bot.findBy({ runtimeId: rollout.runtimeId, runtimePending: true, enabled: true })
			if (!pending.length) return true
			if (Date.now() > limit) {
				for (const bot of pending) await fleet.restoreRuntime(bot.id, bot.generation, 'O bot não confirmou o início a tempo.')
			}
			await Bun.sleep(this.waits.poll)
		}
	}

	/** Finds the bots of the next batch. While the only ones left are restarting, waits for one to come back. */
	private async waitBots(id: number) {
		const limit = Date.now() + this.waits.start
		for (;;) {
			const rollout = await findRunning(id)
			if (!rollout) return
			const bots = await this.findBots(rollout.runtimeId)
			// The process of a bot can end in a loop without a failure. It does not hold the rollout forever.
			if (bots.ready.length || !bots.remaining.length || Date.now() > limit) return { rollout, ...bots }
			await Bun.sleep(this.waits.poll)
		}
	}

	/** Connected bots, those that remain without the version, and which of these are connected, ready to receive it. One that already failed is not waited for. */
	private async findBots(runtimeId: number) {
		const promoted = await Runtime.findOneByOrFail({ promoted: true })
		const bots = await Bot.find({ where: { enabled: true }, order: { id: 'ASC' } })
		const active = bots.filter(({ nodeId, status }) => status !== 'failed' && fleet.isNodeOnline(nodeId))
		const remaining = active.filter(bot => (bot.runtimeId ?? promoted.id) !== runtimeId)
		const isOnline = ({ id }: Bot) => fleet.isBotOnline(id)
		return { connected: active.filter(isOnline), remaining, ready: remaining.filter(isOnline) }
	}

	/** Gives a bot the version in a new generation, unless the rollout stopped or the owner stopped the bot meanwhile. */
	private move(id: number, botId: number) {
		return dataSource.transaction('READ COMMITTED', async manager => {
			const rollout = await Rollout.lockCurrent(manager)
			if (rollout?.id !== id || rollout.state !== 'running') return false
			const bot = await manager.findOne(Bot, { where: { id: botId, enabled: true }, lock: { mode: 'pessimistic_write' } })
			if (!bot) return false
			const promoted = await manager.findOneByOrFail(Runtime, { promoted: true })
			await manager.update(Bot, botId, {
				runtimeId: rollout.runtimeId,
				// A version that never started is not one to return to.
				previousRuntimeId: bot.runtimePending ? bot.previousRuntimeId : bot.runtimeId ?? promoted.id,
				runtimePending: true,
				generation: () => 'generation + 1',
			})
			await manager.update(Rollout, id, { moved: rollout.moved + 1 })
			return true
		})
	}

	/** Promotes the version, which becomes the one of every bot, connected or not. */
	private async finish(id: number) {
		await dataSource.transaction('READ COMMITTED', async manager => {
			const rollout = await Rollout.lockCurrent(manager)
			if (rollout?.id !== id || rollout.state !== 'running') return
			// One statement for all the rows, so that there is always exactly one promoted.
			await manager.createQueryBuilder().update(Runtime).set({ promoted: () => 'id = :id' }).setParameters({ id: rollout.runtimeId }).execute()
			await manager.createQueryBuilder().update(Bot).set({ runtimeId: null, previousRuntimeId: null, runtimePending: false }).execute()
			await manager.update(Rollout, id, { state: 'finished', total: rollout.moved })
		})
	}
}

function findRunning(id: number) {
	return Rollout.findOneBy({ id, state: 'running' })
}

export const rollouts = new Rollouts()
