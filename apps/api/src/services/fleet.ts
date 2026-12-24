import { EventEmitter } from 'node:events'
import type { Ready, Settings } from '@fragment/protocol/bot'
import { pluginKey, type InstanceSpec } from '@fragment/protocol/daemon'
import { manifest } from '@fragment/protocol/manifest'
import { TRPCError } from '@trpc/server'
import { In, IsNull, Not, type EntityManager, type FindOptionsWhere } from 'typeorm'
import { config } from '../config'
import { dataSource } from '../database/datasource'
import { Activity } from '../database/entity/Activity'
import { Bot } from '../database/entity/Bot'
import { BotPlugin } from '../database/entity/BotPlugin'
import { Node } from '../database/entity/Node'
import { Rollout } from '../database/entity/Rollout'
import { Runtime } from '../database/entity/Runtime'
import { Setting } from '../database/entity/Setting'
import type { ActivityRecord, BotLink, FleetEvents, InstanceLog, InstanceStats, InstanceStatus, NodeLink } from '../types/gateway'
import { vault } from './vault'

/** Same limit that the bot applies to its own records. A reason in `ready` comes without one. */
const MAX_MESSAGE_LENGTH = 2000
/** The node gives up after 30 s, and it inspects one file at a time. */
const INSPECTION_LIMIT_MS = 60_000

/** Nodes and bots connected now, and the only way to a daemon. */
class Fleet {
	readonly events = new EventEmitter<FleetEvents>()
	private readonly nodes = new Map<number, NodeLink>()
	private readonly bots = new Map<number, BotLink>()
	/** Last status of each bot. The row does not say which generation its status is from. */
	private readonly statuses = new Map<number, InstanceStatus>()
	/** Failures already recorded of each bot, which repeats its `ready` in each reconnection. */
	private readonly failures = new Map<number, string>()
	private queue = Promise.resolve()

	isNodeOnline(nodeId: number) {
		return this.nodes.has(nodeId)
	}

	isBotOnline(botId: number) {
		return Boolean(this.bots.get(botId)?.report)
	}

	/** Last status since the API started. Before the first one, the row of the bot has it. */
	statusOf(botId: number) {
		return this.statuses.get(botId)
	}

	/** Connected node out of maintenance with the most free memory: what it has minus the memory of its bots. */
	async chooseNode(manager: EntityManager, memoryMb: number) {
		// Locked until the new bot is saved: two creations could take the same free memory.
		const nodes = await manager.find(Node, {
			where: { id: In([...this.nodes.keys()]), maintenance: false },
			lock: { mode: 'pessimistic_write' },
		})
		const [best] = (await this.measureFree(manager, nodes)).sort((a, b) => b.free - a.free)
		if (best && best.free >= memoryMb) return best.id
		throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Nenhum node tem espaço para este bot agora. Tente de novo mais tarde.' })
	}

	/** Refuses more memory for a bot than its node has free. The bot cannot move to another node. */
	async claimMemory(manager: EntityManager, nodeId: number, addedMb: number) {
		const nodes = await manager.find(Node, { where: { id: nodeId }, lock: { mode: 'pessimistic_write' } })
		const [node] = await this.measureFree(manager, nodes)
		if (node!.free >= addedMb) return
		throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'O node deste bot não tem memória livre para este aumento. Escolha um valor menor ou tente de novo mais tarde.' })
	}

	/** Connected node that will inspect a file. One in maintenance serves when there is no other. */
	async chooseInspector() {
		const node = await Node.findOne({ where: { id: In([...this.nodes.keys()]) }, order: { maintenance: 'ASC' } })
		if (node) return node.id
		throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Nenhum node está conectado para inspecionar o arquivo. Tente de novo mais tarde.' })
	}

	/** Manifest that a node reads from a plugin file, with the promoted bot version. */
	async inspect(nodeId: number, sha256: string) {
		const { image } = await Runtime.findOneByOrFail({ promoted: true })
		const url = fileUrl(sha256)
		const { promise, resolve, reject } = Promise.withResolvers<unknown>()
		const fail = (reason: string) => reject(new TRPCError({ code: 'UNPROCESSABLE_CONTENT', message: `A inspeção do arquivo falhou: ${reason}` }))
		const limit = setTimeout(() => fail('o node não respondeu a tempo. Tente de novo.'), INSPECTION_LIMIT_MS)
		const end = () => fail('a conexão com o node terminou. Tente de novo.')
		const link = this.nodes.get(nodeId)
		if (link) link.request({ method: 'plugin.inspect', params: { image, url, sha256 } }, async (error, result) => error ? fail(error.message) : resolve(result), end)
		else end()
		try {
			const { data } = manifest.safeParse(await promise)
			if (data) return data
			throw new TRPCError({ code: 'UNPROCESSABLE_CONTENT', message: 'O manifesto do arquivo não segue o formato de um plugin.' })
		} finally {
			clearTimeout(limit)
		}
	}

	/** What a node has to run, for its `hello`. */
	async instances(nodeId: number) {
		const bots = await Bot.find({ where: { nodeId }, relations: { runtime: true, user: { plan: true } } })
		const promoted = await Runtime.findOneByOrFail({ promoted: true })
		return Promise.all(bots.map(bot => this.spec(bot, promoted)))
	}

	/** Saves a change that reaches the daemon and sends the new generation of each bot. */
	async change(where: FindOptionsWhere<Bot>, values: { enabled?: boolean } = {}) {
		await Bot.update(where, { ...values, generation: () => 'generation + 1' })
		for (const { id } of await Bot.findBy(where)) await this.apply(id)
	}

	/** Sends the saved state of a bot to its node. An offline node receives it in its next `hello`. */
	apply(botId: number) {
		return this.inOrder(async () => {
			const bot = await Bot.findOne({ where: { id: botId }, relations: { runtime: true, user: { plan: true } } })
			// Deleted while this waited for its turn.
			if (!bot) return
			const { nodeId, generation } = bot
			const promoted = await Runtime.findOneByOrFail({ promoted: true })
			const params = await this.spec(bot, promoted)
			this.nodes.get(nodeId)?.request({ method: 'instance.apply', params }, async error => {
				if (error) await this.receiveStatus(nodeId, { botId, generation, state: 'failed', reason: error.message })
			})
		})
	}

	/** Hides a bot and asks its node to remove it. An offline node receives the request in its next `hello`. */
	async remove(bot: Bot) {
		await bot.softRemove()
		await this.inOrder(async () => this.requestRemoval(bot.id, bot.nodeId))
	}

	/** Asks for the removal of the hidden bots of a node, with their data. The row goes away when the node confirms. */
	async removeHidden(nodeId: number) {
		const bots = await Bot.find({ where: { nodeId, deletedAt: Not(IsNull()) }, withDeleted: true })
		for (const { id } of bots) this.requestRemoval(id, nodeId)
	}

	/** Language and variables of a bot, with the secret ones readable. */
	async settings(botId: number): Promise<Settings> {
		const { language } = await Bot.findOneByOrFail({ id: botId })
		const variables: Settings['variables'] = {}
		for (const { plugin, name, value, secret } of await Setting.findBy({ botId })) {
			variables[plugin] = { ...variables[plugin], [name]: secret ? vault.decrypt(value) : value }
		}
		return { language, variables }
	}

	/** Sends the saved language and variables to a connected bot, which uses them without a restart. */
	sendSettings(botId: number) {
		return this.inOrder(async () => {
			const link = this.bots.get(botId)
			if (link) link.send({ type: 'event', name: 'settings.changed', data: await this.settings(botId) })
		})
	}

	connectNode(nodeId: number, link: NodeLink) {
		// A node that comes back can still have its previous connection open here.
		this.nodes.get(nodeId)?.terminate()
		this.nodes.set(nodeId, link)
	}

	disconnectNode(nodeId: number, link: NodeLink) {
		if (this.nodes.get(nodeId) === link) this.nodes.delete(nodeId)
	}

	/** Ends the connection of a deleted node. */
	expelNode(nodeId: number) {
		this.nodes.get(nodeId)?.terminate()
	}

	connectBot(botId: number, link: BotLink) {
		this.bots.get(botId)?.terminate()
		this.bots.set(botId, link)
	}

	disconnectBot(botId: number, link: BotLink) {
		if (this.bots.get(botId) !== link) return
		this.bots.delete(botId)
		this.events.emit('online', botId, false)
	}

	/** Gives a bot back the version it had before the rollout and stops the rollout, in one transaction: a restart of the API cannot see only half of it. */
	async restoreRuntime(botId: number, generation: number, reason: string | null) {
		await dataSource.transaction('READ COMMITTED', async manager => {
			// Locked before the bot, in the same order as the rollout does.
			const rollout = await Rollout.lockCurrent(manager)
			const bot = await manager.findOne(Bot, { where: { id: botId, generation, previousRuntimeId: Not(IsNull()) }, lock: { mode: 'pessimistic_write' } })
			if (!bot) return
			await manager.update(Bot, botId, { runtimeId: bot.previousRuntimeId, previousRuntimeId: null, runtimePending: false })
			if (rollout?.state !== 'running' || rollout.runtimeId !== bot.runtimeId) return
			await manager.update(Rollout, rollout.id, { state: 'stopped', failedBotId: botId, reason })
		})
	}

	/** A status of a bot of another node, or of a generation already replaced, changes nothing. */
	async receiveStatus(nodeId: number, status: InstanceStatus) {
		const { botId, generation, state, reason } = status
		const { affected } = await Bot.update({ id: botId, nodeId, generation, deletedAt: IsNull() }, { status: state, statusReason: reason })
		if (!affected) return
		if (state === 'failed') {
			await this.restoreRuntime(botId, generation, reason)
			await this.restorePlugins(botId, generation, reason)
		}
		this.statuses.set(botId, status)
		this.events.emit('status', status)
		await this.confirm(botId)
	}

	async receiveStats(nodeId: number, stats: InstanceStats) {
		if (await Bot.existsBy({ id: stats.botId, nodeId })) this.events.emit('stats', stats)
	}

	async receiveLog(nodeId: number, log: InstanceLog) {
		if (await Bot.existsBy({ id: log.botId, nodeId })) this.events.emit('log', log)
	}

	async receiveReady(botId: number, { failures }: Ready['data']) {
		this.events.emit('online', botId, true)
		if (failures.length) await this.recordFailures(botId, failures)
		else await this.confirm(botId)
	}

	async record(botId: number, { at, message, ...content }: ActivityRecord) {
		const activity = await Activity.save({ ...content, message: message.slice(0, MAX_MESSAGE_LENGTH), botId, at: new Date(at) })
		this.events.emit('activity', activity)
	}

	/** One read and send at a time, so that an older state never arrives after a newer one. */
	private inOrder(task: () => Promise<void>) {
		const result = this.queue.then(task)
		this.queue = result.catch(() => {})
		return result
	}

	/** What each node has minus the memory of its bots. The nodes have to be locked. */
	private async measureFree(manager: EntityManager, nodes: Node[]) {
		const sums = await manager.createQueryBuilder(Bot, 'bot')
			// A hidden bot takes memory until its node removes it.
			.withDeleted()
			.select('bot.nodeId', 'nodeId')
			.addSelect('SUM(bot.memoryMb)', 'memoryMb')
			.groupBy('bot.nodeId')
			.getRawMany<{ nodeId: number, memoryMb: string }>()
		const used = new Map(sums.map(item => [item.nodeId, Number(item.memoryMb)]))
		return nodes.map(({ id, memoryMb: total }) => ({ id, free: total! - (used.get(id) ?? 0) }))
	}

	private requestRemoval(id: number, nodeId: number) {
		this.nodes.get(nodeId)?.request({ method: 'instance.remove', params: { botId: id, deleteData: true } }, async error => {
			if (error) return
			await Bot.delete({ id, nodeId })
			this.statuses.delete(id)
			this.failures.delete(id)
			this.events.emit('removed', id)
		})
	}

	/** Saves that the current generation works and tells the node, which ends its wait to go back to the previous one. */
	private async confirm(botId: number) {
		const bot = await Bot.findOneBy({ id: botId })
		const status = this.statuses.get(botId)
		const report = this.bots.get(botId)?.report
		// The node stops the old container before it reports `starting`. Until then, the connected bot is the previous generation.
		const isStarted = status?.generation === bot?.generation && (status?.state === 'starting' || status?.state === 'running')
		if (!bot || !isStarted || !report || report.failures.length) return
		const { nodeId, generation } = bot
		await this.editChanges(botId, generation, async (manager, changes) => {
			await manager.update(Bot, botId, { runtimePending: false })
			for (const { id, releaseId } of changes) await manager.update(BotPlugin, id, { confirmedReleaseId: releaseId, failure: null })
		})
		this.nodes.get(nodeId)?.send({ type: 'event', name: 'instance.ready', data: { botId, generation } })
	}

	/** Goes back to the versions that last worked, as the node did, so that the next generation carries them. A plugin that never worked leaves the bot. */
	private async restorePlugins(botId: number, generation: number, reason: string | null) {
		const removed: BotPlugin[] = []
		await this.editChanges(botId, generation, async (manager, changes) => {
			for (const change of changes) {
				// The reason of the plugin itself says more than the one of the node.
				change.failure ??= reason
				if (change.confirmedReleaseId) {
					await manager.update(BotPlugin, change.id, { releaseId: change.confirmedReleaseId, failure: change.failure })
				} else {
					await manager.delete(BotPlugin, change.id)
					removed.push(change)
				}
			}
		})
		const at = new Date().toISOString()
		for (const { plugin, failure } of removed) {
			await this.record(botId, { at, level: 'error', plugin: plugin.key, message: `A instalação falhou e o plugin saiu do bot: ${failure}` })
		}
	}

	/** Edits the plugins changed since the last generation that worked, unless a newer generation replaced this one. */
	private async editChanges(botId: number, generation: number, edit: (manager: EntityManager, changes: BotPlugin[]) => Promise<void>) {
		await dataSource.transaction('READ COMMITTED', async manager => {
			// The lock keeps the generation until the end of the edition.
			if (!await manager.findOne(Bot, { where: { id: botId, generation }, lock: { mode: 'pessimistic_write' } })) return
			const plugins = await manager.find(BotPlugin, { where: { botId }, relations: { plugin: true } })
			await edit(manager, plugins.filter(({ releaseId, confirmedReleaseId }) => releaseId !== confirmedReleaseId))
		})
	}

	private async recordFailures(botId: number, failures: Ready['data']['failures']) {
		const { generation } = await Bot.findOneByOrFail({ id: botId })
		const summary = JSON.stringify([generation, failures])
		if (this.failures.get(botId) === summary) return
		this.failures.set(botId, summary)
		await this.editChanges(botId, generation, async (manager, changes) => {
			for (const { id, plugin: { key } } of changes) {
				const failure = failures.find(({ plugin }) => plugin === key)
				if (failure) await manager.update(BotPlugin, id, { failure: failure.reason.slice(0, MAX_MESSAGE_LENGTH) })
			}
		})
		const at = new Date().toISOString()
		for (const { plugin, reason } of failures) {
			// Without a valid manifest, `plugin` is the name of the file.
			const key = pluginKey.safeParse(plugin).data ?? null
			await this.record(botId, { at, level: 'error', plugin: key, message: key ? reason : `${plugin}: ${reason}` })
		}
	}

	private async spec({ id, generation, enabled, memoryMb, credentialVersion, runtime, user: { plan } }: Bot, promoted: Runtime): Promise<InstanceSpec> {
		const plugins = await BotPlugin.find({ where: { botId: id }, relations: { plugin: true, release: true } })
		return {
			botId: id,
			generation,
			state: enabled ? 'running' : 'stopped',
			image: (runtime ?? promoted).image,
			memoryMb,
			cpu: plan.cpu,
			credential: vault.credential(id, credentialVersion),
			plugins: plugins.map(({ plugin: { key }, release: { version, sha256, signature } }) => ({ key, version, sha256, signature: signature!, url: fileUrl(sha256) })),
		}
	}
}

/** Absolute, so that the node sends its token: it does only to the origin of the API. */
function fileUrl(sha256: string) {
	return new URL(`/files/${sha256}`, config.publicUrl).href
}

export const fleet = new Fleet()
