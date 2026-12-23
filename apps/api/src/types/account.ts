import type { z } from 'zod'
import type { oauthService } from '../schemas/account'

export type OAuthService = z.infer<typeof oauthService>

/** What a login is for: to open a session or to add a service to the open one. */
export type Purpose = 'login' | 'link'

/** The person as the service describes them. */
export interface Profile {
	externalId: string
	name: string
	avatarUrl: string | null
	/** Null when the service does not say that it is verified. */
	email: string | null
}
