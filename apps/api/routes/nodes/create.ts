import { Node } from '../../src/database/entity/Node'
import { createNodeInput, createNodeOutput } from '../../src/schemas/node'
import { hash, random } from '../../src/services/accounts'
import { adminProcedure } from '../../src/trpc'

export const create = adminProcedure.input(createNodeInput).output(createNodeOutput).mutation(async ({ input }) => {
	const token = random()
	const { id } = await Node.save({ name: input.name, tokenHash: hash(token) })
	return { id, token }
})
