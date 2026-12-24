import { Plan } from '../../src/database/entity/Plan'
import { plansOutput } from '../../src/schemas/billing'
import { userProcedure } from '../../src/trpc'

/** From the smallest to the largest. */
export const plans = userProcedure.output(plansOutput).query(() => Plan.find({ order: { memoryMb: 'ASC' } }))
