import { z } from 'zod'
import type { KeyScope } from '../types/plugin'

const keyScope = z.enum(['plugins:publish', 'runtime:publish'] satisfies KeyScope[])

export const keyInput = z.object({ id: z.int() })
export const createKeyInput = z.object({
	name: z.string().trim().min(1, 'Dê um nome à chave.').max(64, 'Use no máximo 64 caracteres.'),
	scope: keyScope,
})

/** The only answer with the key. The database keeps its hash. */
export const createKeyOutput = z.object({ id: z.int(), key: z.string() })

export const keysOutput = z.array(z.object({
	id: z.int(),
	name: z.string(),
	scope: keyScope,
	createdAt: z.date(),
}))
