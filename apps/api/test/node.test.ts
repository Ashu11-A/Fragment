import { afterAll, beforeAll, expect, test } from 'bun:test'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { daemonToApi, PROTOCOL_VERSION, type ApiToDaemon, type DaemonToApi } from '@fragment/protocol/daemon'
import fastify from 'fastify'
import { download } from '../routes/plugins/download'
import { config } from '../src/config'
import { dataSource, openDatabase } from '../src/database/datasource'
import { Bot } from '../src/database/entity/Bot'
import { BotPlugin } from '../src/database/entity/BotPlugin'
import { File } from '../src/database/entity/File'
import { Node } from '../src/database/entity/Node'
import { Plugin } from '../src/database/entity/Plugin'
import { PluginRelease } from '../src/database/entity/PluginRelease'
import { User } from '../src/database/entity/User'
import { gateway } from '../src/gateway'
import { hash } from '../src/services/accounts'
import { fleet } from '../src/services/fleet'

const app = fastify()
let address: string

beforeAll(async () => {
	await openDatabase()
	await app.register(gateway)
	await app.register(download)
	address = (await app.listen({ host: '127.0.0.1', port: 0 })).replace('http', 'ws')
})

afterAll(async () => {
	await app.close()
	await dataSource.destroy()
})

/** A node with one bot and a daemon that keeps what it receives. */
async function connectNode() {
	const token = randomUUID()
	const node = await Node.save({ name: 'Node', tokenHash: hash(token) })
	const user = await User.save({ name: 'Owner' })
	const bot = await Bot.save({ name: 'Bot', token: 'encrypted', userId: user.id, nodeId: node.id })

	const received: ApiToDaemon[] = []
	const socket = new WebSocket(`${address}/gateway/daemon`)
	const send = (message: DaemonToApi) => socket.send(JSON.stringify(daemonToApi.parse(message)))
	await new Promise(resolve => {
		socket.onmessage = ({ data }) => resolve(received.push(JSON.parse(String(data))))
		socket.onopen = () => send({
			type: 'request',
			id: 'hello',
			method: 'hello',
			params: { protocolVersion: PROTOCOL_VERSION, daemonVersion: '2.0.0', credential: token, memoryMb: 4096, cpu: 4 },
		})
	})
	const waitFor = async (count: number) => {
		while (received.length < count) await Bun.sleep(5)
	}
	return { bot, token, received, send, waitFor }
}

function speakAbout(send: (message: DaemonToApi) => void, botId: number) {
	send({ type: 'event', name: 'instance.status', data: { botId, generation: 1, state: 'failed', reason: 'From the daemon' } })
	send({ type: 'event', name: 'instance.stats', data: { botId, cpuPercent: 1, memoryMb: 1 } })
	send({ type: 'event', name: 'instance.log', data: { botId, lines: [{ at: new Date().toISOString(), stream: 'stdout', text: 'From the daemon' }] } })
}

// CRIT-2. Nothing else would warn: the node of the bot keeps working.
test('a node neither receives nor changes a bot of another node', async () => {
	const owner = await connectNode()
	const stranger = await connectNode()
	const instancesOf = ({ received: [hello] }: typeof owner) => hello && 'result' in hello ? hello.result : undefined
	expect(instancesOf(owner)).toMatchObject({ instances: [{ botId: owner.bot.id }] })
	expect(instancesOf(stranger)).toMatchObject({ instances: [{ botId: stranger.bot.id }] })

	await fleet.apply(owner.bot.id)
	await fleet.apply(stranger.bot.id)
	await Promise.all([owner.waitFor(2), stranger.waitFor(2)])
	expect(owner.received.slice(1)).toMatchObject([{ method: 'instance.apply', params: { botId: owner.bot.id } }])
	expect(stranger.received.slice(1)).toMatchObject([{ method: 'instance.apply', params: { botId: stranger.bot.id } }])

	const heard: [string, number][] = []
	const isDone = Promise.withResolvers<void>()
	fleet.events.on('status', ({ botId }) => heard.push(['status', botId]))
	fleet.events.on('stats', ({ botId }) => heard.push(['stats', botId]))
	fleet.events.on('log', ({ botId }) => {
		heard.push(['log', botId])
		if (botId === stranger.bot.id) isDone.resolve()
	})
	// The messages of one node are handled in order: when its own bot is heard, the other one was already ignored.
	speakAbout(stranger.send, owner.bot.id)
	speakAbout(stranger.send, stranger.bot.id)
	await isDone.promise
	expect(heard).toEqual([['status', stranger.bot.id], ['stats', stranger.bot.id], ['log', stranger.bot.id]])
	expect(await Bot.findOneByOrFail({ id: owner.bot.id })).toMatchObject({ status: null, statusReason: null })
	expect(await Bot.findOneByOrFail({ id: stranger.bot.id })).toMatchObject({ status: 'failed', statusReason: 'From the daemon' })
})

/** A plugin of its own in the bot, with its file. */
async function installPlugin({ id: botId, userId }: Bot) {
	const key = `plugin-${randomUUID()}`
	const sha256 = createHash('sha256').update(key).digest('hex')
	const manifest = { key, version: '1.0.0', sdk: '^2.0.0', dependencies: {}, envs: [], intents: [], commands: [], events: [], crons: [], components: [], tables: [] }
	const plugin = await Plugin.save({ key, userId })
	await File.insert({ sha256, size: key.length })
	const release = await PluginRelease.save({ pluginId: plugin.id, version: '1.0.0', manifest, sha256, status: 'approved' })
	await BotPlugin.insert({ botId, pluginId: plugin.id, releaseId: release.id })
	await mkdir(config.filesPath, { recursive: true })
	await writeFile(join(config.filesPath, sha256), key)
	return sha256
}

// CRIT-2. Nothing else would warn: the right node keeps downloading normally.
test('a node does not download a version that only a bot of another node uses', async () => {
	const owner = await connectNode()
	const stranger = await connectNode()
	const files = [await installPlugin(owner.bot), await installPlugin(stranger.bot)]
	const statuses = ({ token }: typeof owner) => Promise.all(files.map(async sha256 => {
		const { statusCode } = await app.inject({ url: `/files/${sha256}`, headers: { authorization: `Bearer ${token}` } })
		return statusCode
	}))
	try {
		expect(await statuses(owner)).toEqual([200, 403])
		expect(await statuses(stranger)).toEqual([403, 200])
	} finally {
		await Promise.all(files.map(sha256 => rm(join(config.filesPath, sha256))))
	}
})
