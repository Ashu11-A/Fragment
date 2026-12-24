import { z } from 'zod'

export const planId = z.enum(['free', 'pro', 'enterprise'])

export const plansOutput = z.array(z.object({
	id: z.string().pipe(planId),
	name: z.string(),
	/** Monthly, in cents of real. Null while the price is not decided. */
	price: z.int().nullable(),
	/** Null is unlimited. */
	maxBots: z.int().nullable(),
	/** Free plugins in each bot. Null is unlimited. */
	maxPlugins: z.int().nullable(),
	/** Of each bot. */
	memoryMb: z.int(),
	/** Of each bot. */
	cpu: z.int(),
}))
