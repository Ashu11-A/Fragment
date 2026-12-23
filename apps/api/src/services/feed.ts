import { EventEmitter } from 'node:events'
import { MoreThan } from 'typeorm'
import { Activity } from '../database/entity/Activity'
import type { Bot } from '../database/entity/Bot'
import type { ConsoleHistory, FeedEvents } from '../types/feed'
import type { InstanceLog, InstanceStats } from '../types/gateway'
import { fleet } from './fleet'

const CONSOLE_LINES = 6000
const ACTIVITY_PAGE = 500

/** What the subscriptions of a bot send. Each one reads again after a change, so a slow browser never accumulates events here. */
class Feed {
	private readonly topics = new EventEmitter<Record<string, []>>().setMaxListeners(0)
	private readonly stats = new Map<number, InstanceStats>()
	private readonly consoles = new Map<number, ConsoleHistory>()
	/** Part of the ids of the console: its count starts again with the API, and an id from before means nothing now. */
	private readonly run = Date.now().toString(36)

	constructor() {
		fleet.events.on('status', ({ botId, state }) => {
			// The numbers of a container that is gone.
			if (state !== 'running') this.stats.delete(botId)
			this.topics.emit(`state:${botId}`)
		})
		fleet.events.on('stats', stats => {
			this.stats.set(stats.botId, stats)
			this.topics.emit(`state:${stats.botId}`)
		})
		fleet.events.on('online', botId => this.topics.emit(`state:${botId}`))
		fleet.events.on('log', log => this.store(log))
		fleet.events.on('activity', ({ botId }) => this.topics.emit(`activity:${botId}`))
		fleet.events.on('removed', botId => {
			this.stats.delete(botId)
			this.consoles.delete(botId)
		})
	}

	/** The whole state now and at each change, so a reconnection needs nothing from before. */
	watch(bot: Bot, signal?: AbortSignal): FeedEvents<'watch'> {
		return this.follow(`state:${bot.id}`, signal, () => {
			const { state, reason } = fleet.statusOf(bot.id) ?? { state: bot.status, reason: bot.statusReason }
			const { cpuPercent, memoryMb } = this.stats.get(bot.id) ?? { cpuPercent: null, memoryMb: null }
			return [[new Date().toISOString(), { status: state, statusReason: reason, online: fleet.isBotOnline(bot.id), cpuPercent, memoryMb }]]
		})
	}

	/** Lines after `lastEventId`, or all the stored ones when the id is not from this run of the API. */
	console(botId: number, lastEventId?: string | null, signal?: AbortSignal): FeedEvents<'console'> {
		const [run, count] = lastEventId?.split(':') ?? []
		let seen = run === this.run ? Number(count) : 0
		return this.follow(`console:${botId}`, signal, () => {
			const { total, lines } = this.consoles.get(botId) ?? { total: 0, lines: [] }
			const pending = lines.slice(Math.max(0, lines.length - (total - seen)))
			seen = total
			return pending.length ? [[`${this.run}:${total}`, pending]] : []
		})
	}

	/** Records after `lastId`, oldest first. */
	activity(botId: number, lastId: number, signal?: AbortSignal): FeedEvents<'activity'> {
		return this.follow(`activity:${botId}`, signal, async function* () {
			let page: Activity[]
			do {
				page = await Activity.find({ where: { botId, id: MoreThan(lastId) }, order: { id: 'ASC' }, take: ACTIVITY_PAGE })
				lastId = page.at(-1)?.id ?? lastId
				if (page.length) yield [String(lastId), page]
			} while (page.length === ACTIVITY_PAGE)
		})
	}

	private store({ botId, lines }: InstanceLog) {
		const history = this.consoles.get(botId) ?? { total: 0, lines: [] }
		history.total += lines.length
		history.lines = [...history.lines, ...lines].slice(-CONSOLE_LINES)
		this.consoles.set(botId, history)
		this.topics.emit(`console:${botId}`)
	}

	/** Reads at once and after each change, until the browser leaves. The changes that come during a read count as one. */
	private async *follow<Event>(topic: string, signal: AbortSignal | undefined, read: () => Iterable<Event> | AsyncIterable<Event>) {
		let next = Promise.withResolvers<void>()
		const wake = () => next.resolve()
		this.topics.on(topic, wake)
		signal?.addEventListener('abort', wake)
		try {
			while (!signal?.aborted) {
				next = Promise.withResolvers()
				yield* read()
				await next.promise
			}
		} finally {
			this.topics.off(topic, wake)
			signal?.removeEventListener('abort', wake)
		}
	}
}

export const feed = new Feed()
