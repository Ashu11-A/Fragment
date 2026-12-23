import { TRPCError } from '@trpc/server'
import { z } from 'zod'
import { Node } from '../../src/database/entity/Node'
import { maintenanceInput } from '../../src/schemas/node'
import { adminProcedure } from '../../src/trpc'

/** Puts a node in maintenance or back in use. */
export const maintenance = adminProcedure.input(maintenanceInput).output(z.void()).mutation(async ({ input }) => {
	const { affected } = await Node.update(input.id, { maintenance: input.maintenance })
	if (!affected) throw new TRPCError({ code: 'NOT_FOUND', message: 'Node não encontrado.' })
})
