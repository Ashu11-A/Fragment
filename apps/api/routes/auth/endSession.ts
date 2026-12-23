import { TRPCError } from '@trpc/server'
import { z } from 'zod'
import { Session } from '../../src/database/entity/Session'
import { userProcedure } from '../../src/trpc'

/** Also signs out, with the id of the current session. */
export const endSession = userProcedure.input(z.object({ id: z.int() })).output(z.void()).mutation(async ({ ctx, input }) => {
	const { affected } = await Session.delete({ id: input.id, userId: ctx.user.id })
	if (!affected) throw new TRPCError({ code: 'NOT_FOUND', message: 'Sessão não encontrada.' })
})
