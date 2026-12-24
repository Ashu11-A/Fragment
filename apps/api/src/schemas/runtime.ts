import { instanceSpec } from '@fragment/protocol/daemon'
import { z } from 'zod'
import { releaseVersion } from './plugin'

export const publishRuntimeInput = z.object({
	image: instanceSpec.shape.image.max(512),
	/** Version of the SDK inside the image. */
	sdk: releaseVersion,
})

export const runtimeInput = z.object({ id: z.int() })

export const runtimesOutput = z.array(z.object({
	id: z.int(),
	image: z.string(),
	sdk: z.string(),
	promoted: z.boolean(),
	createdAt: z.date(),
}))

/** The last rollout, or null before the first one. `moved` counts the bots that received the version, and `total` also those still to receive it. */
export const rolloutOutput = z.object({
	runtimeId: z.int(),
	state: z.enum(['running', 'stopped', 'finished']),
	moved: z.int(),
	total: z.int(),
	/** Why it stopped. The bot is null when it was removed later. */
	failedBot: z.object({ id: z.int(), name: z.string() }).nullable(),
	reason: z.string().nullable(),
}).nullable()
