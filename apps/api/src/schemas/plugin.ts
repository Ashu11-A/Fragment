import { manifest } from '@fragment/protocol/manifest'
import { z } from 'zod'
import type { ReleaseStatus } from '../types/plugin'

/** `x.y.z`, without the build metadata, which has no order. */
export const releaseVersion = z.string().max(64).regex(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/)

export const pluginsInput = z.object({
	/** Part of the key. */
	search: z.string().trim().max(64, 'Use no máximo 64 caracteres na busca.').default(''),
})
export const pluginInput = z.object({ key: z.string() })
export const releaseInput = pluginInput.extend({ version: z.string() })

const published = z.object({
	key: z.string(),
	/** Name of who sent it. */
	creator: z.string(),
	/** The newest one that is published. */
	version: z.string(),
	createdAt: z.date(),
})
export const pluginsOutput = z.array(published)
export const pluginOutput = published.extend({ manifest })

export const minePluginsOutput = z.array(z.object({
	key: z.string(),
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
