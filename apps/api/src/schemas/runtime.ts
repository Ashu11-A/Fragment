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
