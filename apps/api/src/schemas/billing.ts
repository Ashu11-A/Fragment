import { z } from 'zod'

export const planId = z.enum(['free', 'pro', 'enterprise'])

/** Of an account. Null when its plan has a fixed memory. */
export const memoryOutput = z.object({
	/** The values a bot can have. */
	options: z.array(z.int()),
	/** By the bots switched on. */
	usedMb: z.int(),
	totalMb: z.int(),
}).nullable()

export const plansOutput = z.array(z.object({
	id: z.string().pipe(planId),
	name: z.string(),
	/** Monthly, in cents of real. Null while the price is not decided. */
	price: z.int().nullable(),
	/** Null is unlimited. */
	maxBots: z.int().nullable(),
	/** Free plugins in each bot. Null is unlimited. */
	maxPlugins: z.int().nullable(),
	/** Of each new bot, and the smallest choice. */
	memoryMb: z.int(),
	/** Largest choice for a bot. Null when the memory is fixed. */
	maxMemoryMb: z.int().nullable(),
	/** Over the bots switched on. Null without a total. */
	totalMemoryMb: z.int().nullable(),
	/** Of each bot. */
	cpu: z.int(),
}))
