import { Node } from '../../src/database/entity/Node'
import { nodesOutput } from '../../src/schemas/node'
import { fleet } from '../../src/services/fleet'
import { adminProcedure } from '../../src/trpc'

export const list = adminProcedure.output(nodesOutput).query(async () => {
	const nodes = await Node.find({ order: { id: 'ASC' } })
	return nodes.map(node => ({ ...node, online: fleet.isNodeOnline(node.id) }))
})
