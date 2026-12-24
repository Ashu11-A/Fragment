import { afterAll, beforeAll, expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { botToApi, type BotToApi } from '@fragment/protocol/bot'
import { daemonToApi, PROTOCOL_VERSION, type ApiToDaemon, type DaemonToApi, type InstanceSpec } from '@fragment/protocol/daemon'
import fastify from 'fastify'
import { dataSource, openDatabase } from '../src/database/datasource'
import { Bot } from '../src/database/entity/Bot'
import { Node } from '../src/database/entity/Node'
import { Rollout } from '../src/database/entity/Rollout'
import { Runtime } from '../src/database/entity/Runtime'
import { User } from '../src/database/entity/User'
import { gateway } from '../src/gateway'
import { hash } from '../src/services/accounts'
import { fleet } from '../src/services/fleet'
import { rollouts } from '../src/services/rollouts'
import { vault } from '../src/services/vault'
import type { InstanceStatus } from '../src/types/gateway'

const WAITS = { watch: 50, start: 5000, poll: 10 }

const app = fastify()
let address: string

beforeAll(async () => {
	await openDatabase()
	await app.register(gateway)
	address = (await app.listen({ host: '127.0.0.1', port: 0 })).replace('http', 'ws')
	await rollouts.start(app.log, WAITS)
})

afterAll(async () => {
	await app.close()
	await dataSource.destroy()
})

async function until(isDone: () => boolean | Promise<boolean>) {
	while (!await isDone()) await Bun.sleep(5)
}

/** A connection after its `hello`. */
async function connect(path: string, hello: BotToApi | DaemonToApi, receive: (message: ApiToDaemon) => void = () => {}) {
	const socket = new WebSocket(`${address}/gateway/${path}`)
	await new Promise(resolve => {
		socket.onmessage = ({ data }) => {
			resolve(null)
			receive(JSON.parse(String(data)))
		}
		socket.onopen = () => socket.send(JSON.stringify(hello))
	})
	return socket
}

async function connectBot({ credential }: InstanceSpec) {
	const socket = await connect('bot', botToApi.parse({
		type: 'request', id: 'hello', method: 'hello', params: { protocolVersion: PROTOCOL_VERSION, botVersion: '2.0.0', credential },
	}))
	socket.send(JSON.stringify(botToApi.parse({ type: 'event', name: 'ready', data: { plugins: [], failures: [] } })))
	return socket
}

/** Three connected bots in a node of their own, where the image `broken` never starts. */
async function connectFleet(broken: string) {
	const token = randomUUID()
	const { id: nodeId } = await Node.save({ name: 'Node', tokenHash: hash(token) })
	const { id: userId } = await User.save({ name: 'Owner' })
	const bots = await dataSource.manager.save(Bot, ['A', 'B', 'C'].map(name => ({ name, token: vault.encrypt(name), userId, nodeId })))

	const applied: InstanceSpec[] = []
	const sockets = new Map<number, WebSocket>()
	const node = await connect('daemon', daemonToApi.parse({
		type: 'request', id: 'hello', method: 'hello', params: { protocolVersion: PROTOCOL_VERSION, daemonVersion: '2.0.0', credential: token, memoryMb: 4096, cpu: 4 },
	}), message => {
		if ('method' in message && message.method === 'instance.apply') void launch(message.params)
	})
	const report = ({ botId, generation }: InstanceSpec, state: InstanceStatus['state'], reason: string | null = null) => {
		node.send(JSON.stringify(daemonToApi.parse({ type: 'event', name: 'instance.status', data: { botId, generation, state, reason } })))
	}
	const launch = async (spec: InstanceSpec) => {
		applied.push(spec)
		if (spec.image === broken) return report(spec, 'failed', 'The image does not start')
		sockets.get(spec.botId)?.close()
		await until(() => !fleet.isBotOnline(spec.botId))
		report(spec, 'starting')
		sockets.set(spec.botId, await connectBot(spec))
		report(spec, 'running')
	}

	for (const { id } of bots) await fleet.apply(id)
	await until(() => bots.every(({ id }) => fleet.isBotOnline(id)))
	applied.length = 0
	const close = async () => {
		for (const socket of [node, ...sockets.values()]) socket.close()
		await until(() => !fleet.isNodeOnline(nodeId))
	}
	return { bots, applied, close }
}

/** Promotes a version that never starts and waits for the rollout to stop. */
async function stopRollout() {
	const { image: promoted } = await Runtime.findOneByOrFail({ promoted: true })
	const { id, image } = await Runtime.save({ image: `localhost/fragment-bot@sha256:${hash(randomUUID())}`, sdk: '2.0.0' })
	const { bots, applied, close } = await connectFleet(image)
	await rollouts.promote(id)
	await until(async () => (await Bot.findOneByOrFail({ id: bots[0]!.id })).status === 'failed')
	// More than the time that the next batches would take.
	await Bun.sleep(500)
	return { promoted, image, bots, applied, close }
}

// CRIT-1. Nothing else would warn: a rollout without failures works the same.
test('a failed bot keeps the version away from the next batches', async () => {
	const { image, bots: [first], applied, close } = await stopRollout()
	try {
		expect(applied.map(spec => [spec.botId, spec.image])).toEqual([[first!.id, image]])
		expect(await Rollout.findOneByOrFail({ failedBotId: first!.id })).toMatchObject({ state: 'stopped', reason: 'The image does not start', moved: 1, total: 3 })
	} finally {
		await close()
	}
})

// CRIT-2. Nothing else would warn: the bot starts, and only its image differs.
test('a bot that the rollout did not reach keeps its version when it is restarted', async () => {
	const { promoted, bots, applied, close } = await stopRollout()
	try {
		const { id } = bots[2]!
		await fleet.change({ id }, { enabled: true })
		await until(() => applied.length > 1)
		expect(applied[1]).toMatchObject({ botId: id, generation: 2, image: promoted })
	} finally {
		await close()
	}
})
