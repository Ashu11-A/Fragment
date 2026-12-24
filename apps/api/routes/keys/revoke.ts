import { TRPCError } from '@trpc/server'
import { z } from 'zod'
import { Key } from '../../src/database/entity/Key'
import { keyInput } from '../../src/schemas/key'
import { userProcedure } from '../../src/trpc'

export const revoke = userProcedure.input(keyInput).output(z.void()).mutation(async ({ ctx, input }) => {
	const { affected } = await Key.delete({ id: input.id, userId: ctx.user.id })
	if (!affected) throw new TRPCError({ code: 'NOT_FOUND', message: 'Chave não encontrada.' })
})
