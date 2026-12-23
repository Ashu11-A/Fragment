import { TRPCError } from '@trpc/server'
import { z } from 'zod'
import { User } from '../../src/database/entity/User'
import { changePlanInput } from '../../src/schemas/admin'
import { fleet } from '../../src/services/fleet'
import { adminProcedure } from '../../src/trpc'

/** The bots of the user are recreated with the memory and CPU of the new plan. */
export const changePlan = adminProcedure.input(changePlanInput).output(z.void()).mutation(async ({ input: { userId, planId } }) => {
	const { affected } = await User.update(userId, { planId })
	if (!affected) throw new TRPCError({ code: 'NOT_FOUND', message: 'Usuário não encontrado.' })
	await fleet.change({ userId })
})
