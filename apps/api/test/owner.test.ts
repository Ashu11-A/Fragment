import { afterAll, beforeAll, expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { callTRPCProcedure, type AnyTRPCProcedure } from '@trpc/server'
import { router } from '../routes'
import { dataSource, openDatabase } from '../src/database/datasource'
import { Bot } from '../src/database/entity/Bot'
import { Node } from '../src/database/entity/Node'
import { Session } from '../src/database/entity/Session'
import { Setting } from '../src/database/entity/Setting'
import { User } from '../src/database/entity/User'

/** By full name, such as `bots.get`. The type shows them nested. */
const procedures = router._def.procedures as unknown as Record<string, AnyTRPCProcedure>
/** Every other route of `bots.` has to receive the id of a bot. */
const withoutBot = ['bots.create', 'bots.list']
const routes = Object.keys(procedures).filter(path => path.startsWith('bots.') && !withoutBot.includes(path))

beforeAll(openDatabase)
afterAll(() => dataSource.destroy())

/** Calls a route as a user and returns its answer or its error. */
async function call(user: User, path: string, input?: unknown) {
	try {
		return await callTRPCProcedure({
			router,
			path,
			type: procedures[path]!._def.type,
			ctx: { session: Session.create({ user }) },
			getRawInput: async () => input,
			signal: undefined,
			batchIndex: 0,
		})
	} catch (error) {
		return error
	}
}

// CRIT-1. Nothing else would warn: the owner still sees the right data.
test('a bot of another person does not exist in any route', async () => {
	const owner = await User.save({ name: 'Owner' })
	const stranger = await User.save({ name: 'Stranger' })
	const node = await Node.save({ name: 'Node', tokenHash: randomUUID() })
	const { id } = await Bot.save({ name: 'Bot', token: 'encrypted', userId: owner.id, nodeId: node.id })
	const before = await Bot.findOneByOrFail({ id })

	expect(await call(owner, 'bots.get', { id })).toMatchObject({ id, name: 'Bot' })
	expect(await call(stranger, 'bots.list')).toEqual([])
	expect(routes).not.toBeEmpty()
	for (const path of routes) {
		// Without the other fields: the owner is checked before them, and a route that skips the check answers something else.
		const [foreign, unknown] = [await call(stranger, path, { id }), await call(stranger, path, { id: 0 })]
		expect({ path, foreign }).toMatchObject({ path, foreign: { code: 'NOT_FOUND', message: 'Bot não encontrado.' } })
		expect({ path, unknown }).toEqual({ path, unknown: foreign })
	}
	expect(await Bot.findOneByOrFail({ id })).toEqual(before)
	expect(await Setting.existsBy({ botId: id })).toBe(false)
})
