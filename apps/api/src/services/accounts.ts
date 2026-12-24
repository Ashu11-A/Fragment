import { createHash, randomBytes } from 'node:crypto'
import { TRPCError } from '@trpc/server'
import { LessThan, MoreThan } from 'typeorm'
import type { z } from 'zod'
import { config } from '../config'
import { dataSource } from '../database/datasource'
import { Identity } from '../database/entity/Identity'
import { Session } from '../database/entity/Session'
import { User } from '../database/entity/User'
import { accessToken, callbackQuery, discordUser, googleUser } from '../schemas/account'
import type { LoginFailure, OAuthService, Profile, Purpose } from '../types/account'

/** Date of the last update written in LICENSE.pt-BR.md. */
export const LICENSE_VERSION = '2025-03-01'
export const SESSION_SECONDS = 30 * 24 * 60 * 60
/** `Lax` keeps the cookies in the return of the service and out of the requests that other sites make. */
export const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: config.publicUrl.startsWith('https:') } as const
const REQUEST_LIMIT_MS = 10_000

const providers = {
	discord: {
		label: 'Discord',
		scope: 'identify email',
		authorize: 'https://discord.com/oauth2/authorize',
		token: 'https://discord.com/api/oauth2/token',
		user: 'https://discord.com/api/users/@me',
		profile: discordUser,
	},
	google: {
		label: 'Google',
		scope: 'openid email profile',
		authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
		token: 'https://oauth2.googleapis.com/token',
		user: 'https://openidconnect.googleapis.com/v1/userinfo',
		profile: googleUser,
	},
}

export const random = () => randomBytes(32).toString('base64url')
export const hash = (token: string) => createHash('sha256').update(token).digest('hex')

/** Failure of a page of the login, which reaches the dashboard as a code. */
export class LoginError extends Error {
	constructor(readonly code: LoginFailure, options?: ErrorOptions) {
		super(`Login failed: ${code}`, options)
	}
}

/** Logins by other services, links between them and sessions. */
class Accounts {
	/** `flow` goes in a cookie, so that only this browser can finish what it started. */
	start(service: OAuthService, purpose: Purpose) {
		const state = random()
		const verifier = random()
		const address = new URL(this.address(service, 'authorize'))
		address.search = new URLSearchParams({
			response_type: 'code',
			client_id: config[service].id,
			redirect_uri: this.callback(service),
			scope: providers[service].scope,
			state,
			code_challenge: createHash('sha256').update(verifier).digest('base64url'),
			code_challenge_method: 'S256',
		}).toString()
		return { address: address.href, flow: [service, purpose, state, verifier].join('.') }
	}

	/** Purpose of the login that `flow` started. */
	purpose(flow: string | undefined) {
		return flow?.split('.')[1] as Purpose | undefined
	}

	/** Checks the return of the service against the `flow` of the browser and reads who signed in. */
	async finish(service: OAuthService, flow: string | undefined, query: unknown) {
		const [startedService, purpose, state, verifier] = flow?.split('.') ?? []
		const { data } = callbackQuery.safeParse(query)
		if (!data || !verifier || startedService !== service || data.state !== state) {
			throw new LoginError('expired')
		}
		if (!data.code) throw new LoginError('cancelled')
		return { purpose: purpose as Purpose, profile: await this.identify(service, data.code, verifier) }
	}

	/** Opens a session and returns its token. */
	async login(service: OAuthService, profile: Profile, userAgent = '') {
		const userId = await this.enter(service, profile)
		if (await Identity.existsBy({ userId, service: 'discord', externalId: config.adminDiscordId })) await User.update(userId, { admin: true })
		await Session.delete({ expiresAt: LessThan(new Date()) })
		const token = random()
		await Session.insert({
			userId,
			tokenHash: hash(token),
			userAgent: userAgent.slice(0, 512) || null,
			expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
		})
		return token
	}

	async authenticate(token: string | undefined) {
		if (!token) return null
		return Session.findOne({ where: { tokenHash: hash(token), expiresAt: MoreThan(new Date()) }, relations: { user: true } })
	}

	async link(userId: number, service: OAuthService, { externalId, email }: Profile) {
		const identity = await Identity.findOneBy({ service, externalId })
		if (identity?.userId === userId) return
		if (identity) throw new LoginError('taken')
		if (await Identity.existsBy({ userId, service })) throw new LoginError('linked')
		await Identity.insert({ userId, service, externalId, email })
	}

	async unlink(userId: number, service: OAuthService) {
		await dataSource.transaction(async manager => {
			// Two requests at the same time could each remove one of the two logins.
			await manager.findOneOrFail(User, { where: { id: userId }, lock: { mode: 'pessimistic_write' } })
			const identities = await manager.findBy(Identity, { userId })
			const identity = identities.find(item => item.service === service)
			if (!identity) throw new TRPCError({ code: 'NOT_FOUND', message: `Sua conta não tem login do ${providers[service].label}.` })
			if (identities.length === 1) throw new TRPCError({ code: 'CONFLICT', message: 'Este é o único login da conta. Vincule outro antes de remover este.' })
			await manager.remove(identity)
		})
	}

	/** Account of the login, created on the first time. The e-mail never chooses it: whoever controls a repeated one would take the account. */
	private async enter(service: OAuthService, { externalId, name, avatarUrl, email }: Profile) {
		const identity = await Identity.findOneBy({ service, externalId })
		if (identity) {
			identity.email = email
			await identity.save()
			return identity.userId
		}
		const known = email && await Identity.findOneBy({ email })
		// Another first login of the same person can end after the first lookup, and here it is the owner of the e-mail.
		if (known && known.service === service && known.externalId === externalId) return known.userId
		if (known) throw new LoginError(`email-${known.service}`)
		try {
			return await dataSource.transaction(async manager => {
				const user = await manager.save(User, { name, avatarUrl })
				await manager.insert(Identity, { userId: user.id, service, externalId, email })
				return user.id
			})
		} catch (error) {
			// It can also end after the second lookup, and then the unique key refuses this one.
			const winner = await Identity.findOneBy({ service, externalId })
			if (winner) return winner.userId
			throw error
		}
	}

	private async identify(service: OAuthService, code: string, verifier: string) {
		const { id, secret } = config[service]
		const { access_token } = await this.request(service, 'token', accessToken, {
			method: 'POST',
			body: new URLSearchParams({
				grant_type: 'authorization_code',
				code,
				redirect_uri: this.callback(service),
				client_id: id,
				client_secret: secret,
				code_verifier: verifier,
			}),
		})
		return this.request(service, 'user', providers[service].profile, { headers: { authorization: `Bearer ${access_token}` } })
	}

	private async request<Output>(service: OAuthService, action: 'token' | 'user', schema: z.ZodType<Output>, init: RequestInit) {
		try {
			const response = await fetch(this.address(service, action), { ...init, signal: AbortSignal.timeout(REQUEST_LIMIT_MS) })
			if (!response.ok) throw new Error(`${service} answered ${response.status} to ${action}`)
			return schema.parse(await response.json())
		} catch (cause) {
			throw new LoginError('unavailable', { cause })
		}
	}

	private address(service: OAuthService, action: 'authorize' | 'token' | 'user') {
		const { url } = config[service]
		return url ? `${url}/${action}` : providers[service][action]
	}

	private callback(service: OAuthService) {
		return new URL(`/auth/${service}/callback`, config.publicUrl).href
	}
}

export const accounts = new Accounts()
