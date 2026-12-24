import { z } from 'zod'
import { changePlanInput } from '../../src/schemas/admin'
import { capacity } from '../../src/services/capacity'
import { adminProcedure } from '../../src/trpc'

export const changePlan = adminProcedure.input(changePlanInput).output(z.void()).mutation(({ input: { userId, planId } }) => capacity.changePlan(userId, planId))
