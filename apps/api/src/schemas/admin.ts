import { z } from 'zod'
import { accountOutput } from './account'
import { planId } from './billing'

export const changePlanInput = z.object({ userId: z.int(), planId })

export const usersInput = z.object({
	/** Part of the name or of an e-mail. */
	search: z.string().trim().max(320, 'Use no máximo 320 caracteres na busca.').default(''),
	page: z.int().min(1).default(1),
})

export const usersOutput = z.object({
	users: z.array(accountOutput.pick({ id: true, name: true, planId: true, identities: true })),
	/** Of the whole search, not only of this page. */
	total: z.int(),
	pageSize: z.int(),
})
