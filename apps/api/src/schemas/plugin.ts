import { manifest } from '@fragment/protocol/manifest'
import { z } from 'zod'
import type { ReleaseStatus } from '../types/plugin'
import { paymentService } from './billing'

/** `x.y.z`, without the build metadata, which has no order. */
export const releaseVersion = z.string().max(64).regex(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/)

const priceMessage = 'Use 0 para um plugin gratuito ou um preço de R$ 5,00 a R$ 1.000,00.'

export const pluginsInput = z.object({
	/** Part of the key. */
	search: z.string().trim().max(64, 'Use no máximo 64 caracteres na busca.').default(''),
})
export const pluginInput = z.object({ key: z.string() })
export const releaseInput = pluginInput.extend({ version: z.string() })
export const setPriceInput = pluginInput.extend({
	/** In cents of real. Zero is free. The minimum keeps the part of the platform above the card fee, which it pays. */
	price: z.int(priceMessage).refine(price => price === 0 || (price >= 500 && price <= 100_000), priceMessage),
})

const published = z.object({
	key: z.string(),
	/** Name of who sent it. */
	creator: z.string(),
	/** The newest one that is published. */
	version: z.string(),
	createdAt: z.date(),
	/** In cents of real. Zero is free. */
	price: z.int(),
})
export const pluginsOutput = z.array(published)
export const pluginOutput = published.extend({
	manifest,
	/** Where it can be bought. Empty when it is free. */
	services: z.array(paymentService),
	/** Whether the account can install it: it is free, the account created it or bought it. */
	owned: z.boolean(),
})

export const minePluginsOutput = z.array(z.object({
	key: z.string(),
	/** In cents of real. Zero is free. */
	price: z.int(),
	releases: z.array(z.object({
		version: z.string(),
		status: z.enum(['pending', 'approved', 'refused', 'withdrawn'] satisfies ReleaseStatus[]),
		/** Why it was refused. */
		reason: z.string().nullable(),
		createdAt: z.date(),
	})),
}))

export const submissionInput = z.object({ id: z.int() })
export const refuseSubmissionInput = submissionInput.extend({
	reason: z.string().trim().min(1, 'Diga o motivo da recusa.').max(2000, 'Use no máximo 2000 caracteres.'),
})

export const submissionsOutput = z.array(z.object({
	id: z.int(),
	/** Key of the plugin. */
	plugin: z.string(),
	version: z.string(),
	creator: z.string(),
	/** In bytes. */
	size: z.int(),
	sha256: z.string(),
	/** Extracted from the file by a node. */
	manifest,
	createdAt: z.date(),
}))
