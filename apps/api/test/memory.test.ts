import { afterAll, beforeAll, expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { router } from '../routes'
import { dataSource, openDatabase } from '../src/database/datasource'
import { Bot } from '../src/database/entity/Bot'
import { Node } from '../src/database/entity/Node'
import { Session } from '../src/database/entity/Session'
import { User } from '../src/database/entity/User'
import { fleet } from '../src/services/fleet'

const link = { send() {}, request() {}, terminate() {} }
let nodeId: number

beforeAll(async () => {
	await openDatabase()
	const node = await Node.save({ name: 'Node', tokenHash: randomUUID(), memoryMb: 1_048_576 })
	nodeId = node.id
	fleet.connectNode(nodeId, link)
})

afterAll(async () => {
	fleet.disconnectNode(nodeId, link)
	await dataSource.destroy()
})

/** An Enterprise account with 4 bots, and its routes. */
async function openAccount(values: { enabled: boolean, memoryMb: number }) {
	const user = await User.save({ name: 'Owner', planId: 'enterprise' })
	const bots = await dataSource.manager.save(Bot, Array.from({ length: 4 }, () => ({ name: 'Bot', token: 'encrypted', userId: user.id, nodeId, ...values })))
	return { bots, userId: user.id, api: router.createCaller({ session: Session.create({ user }) }) }
}

/** Sends the requests together. Only those that fit in 16384 MB are accepted, and the others are refused by the limit. */
async function expectAccepted(count: number, userId: number, send: () => Promise<unknown>[]) {
	const { requests, results } = await dataSource.transaction(async manager => {
		// What each request needs to save. Without the lock of the account, all of them pass the check and wait here.
		await manager.find(Node, { where: { id: nodeId }, lock: { mode: 'pessimistic_write' } })
		await manager.find(Bot, { where: { userId }, lock: { mode: 'pessimistic_write' } })
		const requests = send()
		const results = Promise.allSettled(requests)
		// MariaDB renews the list of waits only after 0.1 s without a read.
		do await Bun.sleep(150)
		while (await countWaiting() < requests.length)
		return { requests, results }
	})
	const refusals = (await results).filter(({ status }) => status === 'rejected')
	expect(refusals).toEqual(Array(requests.length - count).fill({ status: 'rejected', reason: expect.objectContaining({ code: 'FORBIDDEN' }) }))
	expect(await Bot.sum('memoryMb', { userId, enabled: true })).toBeLessThanOrEqual(16384)
}

async function countWaiting() {
	const [{ count }] = await dataSource.query<[{ count: string }]>("SELECT COUNT(*) AS count FROM information_schema.INNODB_TRX WHERE trx_state = 'LOCK WAIT'")
	return Number(count)
}

// CRIT-1. Nothing else would warn: each request alone is still refused correctly.
test('simultaneous creations stay inside the total of the account', async () => {
	const { userId, api } = await openAccount({ enabled: false, memoryMb: 512 })
	await expectAccepted(2, userId, () => Array.from({ length: 4 }, () => api.bots.create({ name: 'Bot', token: 'fake', memoryMb: 8192 })))
})

test('bots switched on together stay inside the total of the account', async () => {
	const { bots, userId, api } = await openAccount({ enabled: false, memoryMb: 8192 })
	await expectAccepted(2, userId, () => bots.map(({ id }, index) => index % 2 ? api.bots.start({ id }) : api.bots.restart({ id })))
})

test('simultaneous memory changes stay inside the total of the account', async () => {
	const { bots, userId, api } = await openAccount({ enabled: true, memoryMb: 512 })
	await expectAccepted(1, userId, () => bots.map(({ id }) => api.bots.setMemory({ id, memoryMb: 8192 })))
})
