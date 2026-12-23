import { TRPCError } from '@trpc/server'
import { z } from 'zod'
import { Bot } from '../../src/database/entity/Bot'
import { Node } from '../../src/database/entity/Node'
import { nodeInput } from '../../src/schemas/node'
import { fleet } from '../../src/services/fleet'
import { adminProcedure } from '../../src/trpc'

export const remove = adminProcedure.input(nodeInput).output(z.void()).mutation(async ({ input }) => {
	// Hidden bots count too: only this node can still remove their containers and data.
	if (await Bot.exists({ where: { nodeId: input.id }, withDeleted: true })) {
		throw new TRPCError({ code: 'CONFLICT', message: 'Este node ainda tem bots. Exclua-os antes, com o node conectado.' })
	}
	const { affected } = await Node.delete(input.id)
	if (!affected) throw new TRPCError({ code: 'NOT_FOUND', message: 'Node não encontrado.' })
	fleet.expelNode(input.id)
})
