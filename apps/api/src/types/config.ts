import type { KeyObject } from 'node:crypto'

export interface VaultKey {
	id: string
	key: Buffer
}

export interface OAuthClient {
	id: string
	secret: string
	/** Replaces the addresses of the service, for the fake one: `<url>/authorize`, `<url>/token` and `<url>/user`. */
	url?: string
}

export interface StripeAccount {
	secretKey: string
	/** Checks the signature of the notifications. */
	webhookSecret: string
	/** Replaces the address of the API, for the fake service. */
	url?: string
}

export interface MercadoPagoAccount {
	/** Of the platform, which receives the subscriptions. */
	accessToken: string
	/** Checks the signature of the notifications. */
	webhookSecret: string
	/** With `clientSecret`, connects the accounts of the creators. */
	clientId: string
	clientSecret: string
	/** Replaces the address of the API, for the fake service. */
	url?: string
	/** Replaces the address of the page where the creator authorizes the connection. */
	authUrl?: string
}

export interface Config {
	databaseUrl: string
	host: string
	port: number
	/** Address of the API seen by the browser. */
	publicUrl: string
	/** The first encrypts, all decrypt. */
	vaultKeys: VaultKey[]
	/** HMAC key of the bot credentials. */
	credentialSecret: string
	/** Ed25519 private key. */
	signingKey: KeyObject
	/** Reference by digest. */
	botImage: string
	discord: OAuthClient
	google: OAuthClient
	/** Absent when the service is not offered. */
	stripe?: StripeAccount
	/** Absent when the service is not offered. */
	mercadopago?: MercadoPagoAccount
	adminDiscordId: string
	/** Folder with the built dashboard. */
	dashboardPath: string
	/** Folder with the plugin files, each named by its `sha256`. */
	filesPath: string
}
