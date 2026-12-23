import { z } from 'zod'

export const nodeInput = z.object({ id: z.int() })
export const createNodeInput = z.object({ name: z.string().trim().min(1, 'Dê um nome ao node.').max(64, 'Use no máximo 64 caracteres.') })
export const maintenanceInput = nodeInput.extend({ maintenance: z.boolean() })

/** The only answer with the token. The database keeps its hash. */
export const createNodeOutput = z.object({ id: z.int(), token: z.string() })

export const nodesOutput = z.array(z.object({
	id: z.int(),
	name: z.string(),
	online: z.boolean(),
	maintenance: z.boolean(),
	/** Null until the first connection. */
	memoryMb: z.int().nullable(),
	cpu: z.number().nullable(),
	createdAt: z.date(),
}))
