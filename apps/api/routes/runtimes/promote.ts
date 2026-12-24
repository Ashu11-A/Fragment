import { TRPCError } from '@trpc/server'
import { z } from 'zod'
import { Runtime } from '../../src/database/entity/Runtime'
import { runtimeInput } from '../../src/schemas/runtime'
import { adminProcedure } from '../../src/trpc'

/** Restarts no bot: each one receives the image in its next generation. */
export const promote = adminProcedure.input(runtimeInput).output(z.void()).mutation(async ({ input: { id } }) => {
	if (!await Runtime.existsBy({ id })) throw new TRPCError({ code: 'NOT_FOUND', message: 'Versão do bot não encontrada.' })
	// One statement for all the rows, so that there is always exactly one promoted.
	await Runtime.createQueryBuilder().update().set({ promoted: () => 'id = :id' }).setParameters({ id }).execute()
})
