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
	adminDiscordId: string
	/** Folder with the built dashboard. */
	dashboardPath: string
	/** Folder with the plugin files, each named by its `sha256`. */
	filesPath: string
}
