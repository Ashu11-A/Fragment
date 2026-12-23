import { z } from 'zod'

export const changePlanInput = z.object({ userId: z.int(), planId: z.enum(['free', 'pro', 'enterprise']) })
