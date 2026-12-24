import { dataSource } from '../../src/database/datasource'
import { Bot } from '../../src/database/entity/Bot'
import { createBotInput, createBotOutput } from '../../src/schemas/bot'
import { entitlements } from '../../src/services/entitlements'
import { fleet } from '../../src/services/fleet'
import { vault } from '../../src/services/vault'
import { userProcedure } from '../../src/trpc'

export const create = userProcedure.input(createBotInput).output(createBotOutput).mutation(async ({ ctx, input }) => {
	const userId = ctx.user.id
	// Each query has to see what another creation saved while this one waited for the locks.
	const { id } = await dataSource.transaction('READ COMMITTED', async manager => {
		const memoryMb = await entitlements.claimBot(manager, userId, input.memoryMb)
		const nodeId = await fleet.chooseNode(manager, memoryMb)
		return manager.save(Bot, { name: input.name, token: vault.encrypt(input.token), memoryMb, userId, nodeId })
	})
	await fleet.apply(id)
	return { id }
})
