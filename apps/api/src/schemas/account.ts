import { z } from 'zod'
import type { Profile } from '../types/account'

export const oauthService = z.enum(['discord', 'google'])

/** A person who refuses the login comes back without `code`. */
export const callbackQuery = z.object({ state: z.string(), code: z.string().optional() })

export const accessToken = z.object({ access_token: z.string() })

export const discordUser = z.object({
	id: z.string(),
	username: z.string(),
	global_name: z.string().nullable(),
	avatar: z.string().nullable(),
	email: z.string().nullish(),
	verified: z.boolean().optional(),
}).transform((user): Profile => ({
	externalId: user.id,
	name: user.global_name ?? user.username,
	avatarUrl: user.avatar && `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png`,
	email: user.verified && user.email ? user.email : null,
}))

export const googleUser = z.object({
	sub: z.string(),
	name: z.string().default('Sem nome'),
	/** An address that does not fit in the column is left out. */
	picture: z.string().max(512).nullable().catch(null),
	email: z.string().optional(),
	email_verified: z.boolean().optional(),
}).transform((user): Profile => ({
	externalId: user.sub,
	name: user.name,
	avatarUrl: user.picture,
	email: user.email_verified && user.email ? user.email : null,
}))

export const accountOutput = z.object({
	id: z.number(),
	name: z.string(),
	avatarUrl: z.string().nullable(),
	admin: z.boolean(),
	planId: z.string(),
	identities: z.array(z.object({ service: oauthService, email: z.string().nullable() })),
	license: z.object({
		/** The one to accept now. */
		current: z.string(),
		/** The last one accepted. */
		accepted: z.string().nullable(),
		acceptedAt: z.date().nullable(),
	}),
})

export const sessionsOutput = z.array(z.object({
	id: z.number(),
	userAgent: z.string().nullable(),
	createdAt: z.date(),
	expiresAt: z.date(),
	/** The session that made this request. */
	current: z.boolean(),
}))
