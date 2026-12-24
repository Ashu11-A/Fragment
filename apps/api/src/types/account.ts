import type { z } from 'zod'
import type { oauthService } from '../schemas/account'

export type OAuthService = z.infer<typeof oauthService>

/** What a login is for: to open a session or to add a service to the open one. */
export type Purpose = 'login' | 'link'

/** Why a login or a link failed. The dashboard has the text of each one. */
export type LoginFailure =
	/** It did not start in this browser, or took too long. */
	| 'expired'
	| 'cancelled'
	/** The service did not confirm who signed in. */
	| 'unavailable'
	/** An account that signs in by the service in the code already has the e-mail. */
	| `email-${OAuthService}`
	/** Linking needs an open session. */
	| 'session'
	/** The login belongs to another account. */
	| 'taken'
	/** The account already has another login of the service. */
	| 'linked'
	| 'internal'

/** The person as the service describes them. */
export interface Profile {
	externalId: string
	name: string
	avatarUrl: string | null
	/** Null when the service does not say that it is verified. */
	email: string | null
}
