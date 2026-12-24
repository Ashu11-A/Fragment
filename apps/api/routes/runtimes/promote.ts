import { TRPCError } from '@trpc/server'
import { z } from 'zod'
import { Runtime } from '../../src/database/entity/Runtime'
import { runtimeInput } from '../../src/schemas/runtime'
import { rollouts } from '../../src/services/rollouts'
import { adminProcedure } from '../../src/trpc'

/** Starts the rollout of the version, in place of the current one. The version is promoted when the last batch works. */
export const promote = adminProcedure.input(runtimeInput).output(z.void()).mutation(async ({ input: { id } }) => {
	if (!await Runtime.existsBy({ id })) throw new TRPCError({ code: 'NOT_FOUND', message: 'Versão do bot não encontrada.' })
	await rollouts.promote(id)
})
