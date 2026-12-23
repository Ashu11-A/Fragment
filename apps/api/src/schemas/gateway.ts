import { id, PROTOCOL_VERSION, text } from '@fragment/protocol/daemon'
import { z } from 'zod'

/** Read before the whole message is checked, so that even a refused request gets an answer. */
export const requestEnvelope = z.object({ type: z.literal('request'), id: text, params: z.unknown() })

/** Another version can have other fields, and has to be told about the version and not about them. */
export const otherVersion = z.object({ protocolVersion: id.refine(version => version !== PROTOCOL_VERSION) })
