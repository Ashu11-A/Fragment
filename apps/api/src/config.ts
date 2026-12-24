import { createPrivateKey } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseEnv } from 'node:util'
import { z } from 'zod'
import type { Config } from './types/config'

const secrets = [
	'VAULT_KEYS', 'CREDENTIAL_SECRET', 'SIGNING_KEY', 'DISCORD_CLIENT_SECRET', 'GOOGLE_CLIENT_SECRET',
	'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'MERCADOPAGO_ACCESS_TOKEN', 'MERCADOPAGO_WEBHOOK_SECRET', 'MERCADOPAGO_CLIENT_SECRET',
] as const
const KEY_BYTES = 32

const filled = z.string().min(1)
const webUrl = z.url({ protocol: /^https?$/, error: 'use um endereço http:// ou https://' })

const vaultKeys = z.string().transform((value, context) => {
	const keys = value.split(',').map(item => {
		const [id = '', secret = ''] = item.trim().split(':')
		return { id, key: Buffer.from(secret, 'base64') }
	})
	const isValid = keys.every(({ id, key }) => /^[\w-]+$/.test(id) && key.length === KEY_BYTES)
	if (isValid && new Set(keys.map(({ id }) => id)).size === keys.length) return keys
	context.addIssue('use <id>:<32 bytes em base64>, separadas por vírgula e sem repetir o id')
	return z.NEVER
})

const signingKey = z.string().transform((value, context) => {
	try {
		const key = createPrivateKey({ key: Buffer.from(value, 'base64'), format: 'der', type: 'pkcs8' })
		if (key.asymmetricKeyType === 'ed25519') return key
	} catch {
		// Not a key at all: the same message serves.
	}
	context.addIssue('use uma chave privada Ed25519 em PKCS#8 DER e base64')
	return z.NEVER
})

const stripe = z.object({
	STRIPE_SECRET_KEY: filled,
	STRIPE_WEBHOOK_SECRET: filled,
})

const mercadopago = z.object({
	MERCADOPAGO_ACCESS_TOKEN: filled,
	MERCADOPAGO_WEBHOOK_SECRET: filled,
	MERCADOPAGO_CLIENT_ID: filled,
	MERCADOPAGO_CLIENT_SECRET: filled,
})

const environment = z.object({
	DATABASE_URL: z.url({ protocol: /^mysql$/, error: 'use mysql://usuario:senha@host:porta/banco' }),
	HOST: filled,
	PORT: z.coerce.number('use um número de porta').int().min(1).max(65535),
	PUBLIC_URL: webUrl,
	VAULT_KEYS: vaultKeys,
	CREDENTIAL_SECRET: z.string().min(32, 'use pelo menos 32 caracteres'),
	SIGNING_KEY: signingKey,
	BOT_IMAGE: z.string().regex(/@sha256:[0-9a-f]{64}$/, 'use a imagem com o digest: <imagem>@sha256:<64 dígitos>'),
	DISCORD_CLIENT_ID: filled,
	DISCORD_CLIENT_SECRET: filled,
	GOOGLE_CLIENT_ID: filled,
	GOOGLE_CLIENT_SECRET: filled,
	ADMIN_DISCORD_ID: z.string().regex(/^\d{17,20}$/, 'use o ID numérico da conta no Discord'),
	DISCORD_OAUTH_URL: webUrl.optional(),
	GOOGLE_OAUTH_URL: webUrl.optional(),
	STRIPE_API_URL: webUrl.optional(),
	MERCADOPAGO_API_URL: webUrl.optional(),
	MERCADOPAGO_AUTH_URL: webUrl.optional(),
	stripe: stripe.optional(),
	mercadopago: mercadopago.optional(),
	DASHBOARD_PATH: z.string().default(join(import.meta.dirname, '../../dashboard/dist')),
	FILES_PATH: z.string().default(join(import.meta.dirname, '../files')),
})

/** Ends the process when a variable is wrong. The message has the names, never the values. */
function readConfig(): Config {
	// An empty line of the .env file is the same as a missing one.
	const values = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value))
	// The optional variables are commented out in the example, and their values count too.
	const example = parseEnv(readFileSync(join(import.meta.dirname, '../.env.example'), 'utf8').replace(/^# (?=[A-Z_]+=)/gm, ''))
	const copied = secrets.filter(name => values[name] === example[name])
	if (copied.length) refuse(copied.map(name => `${name}: troque o valor de exemplo por um segredo seu`))

	// A payment service without any of its variables is absent. With only some, the others are missing.
	const pick = (service: z.ZodObject) => Object.keys(service.shape).some(name => values[name]) ? values : undefined
	const { data: env, error } = environment.safeParse({ ...values, stripe: pick(stripe), mercadopago: pick(mercadopago) })
	if (error) {
		refuse(error.issues.map(({ path, message }) => {
			const name = String(path.at(-1))
			return `${name}: ${values[name] ? message : 'não está definida'}`
		}))
	}
	return {
		databaseUrl: env.DATABASE_URL,
		host: env.HOST,
		port: env.PORT,
		publicUrl: env.PUBLIC_URL,
		vaultKeys: env.VAULT_KEYS,
		credentialSecret: env.CREDENTIAL_SECRET,
		signingKey: env.SIGNING_KEY,
		botImage: env.BOT_IMAGE,
		discord: { id: env.DISCORD_CLIENT_ID, secret: env.DISCORD_CLIENT_SECRET, url: env.DISCORD_OAUTH_URL },
		google: { id: env.GOOGLE_CLIENT_ID, secret: env.GOOGLE_CLIENT_SECRET, url: env.GOOGLE_OAUTH_URL },
		stripe: env.stripe && {
			secretKey: env.stripe.STRIPE_SECRET_KEY,
			webhookSecret: env.stripe.STRIPE_WEBHOOK_SECRET,
			url: env.STRIPE_API_URL,
		},
		mercadopago: env.mercadopago && {
			accessToken: env.mercadopago.MERCADOPAGO_ACCESS_TOKEN,
			webhookSecret: env.mercadopago.MERCADOPAGO_WEBHOOK_SECRET,
			clientId: env.mercadopago.MERCADOPAGO_CLIENT_ID,
			clientSecret: env.mercadopago.MERCADOPAGO_CLIENT_SECRET,
			url: env.MERCADOPAGO_API_URL,
			authUrl: env.MERCADOPAGO_AUTH_URL,
		},
		adminDiscordId: env.ADMIN_DISCORD_ID,
		dashboardPath: resolve(env.DASHBOARD_PATH),
		filesPath: resolve(env.FILES_PATH),
	}
}

function refuse(problems: string[]): never {
	console.error(`[api] Configuração inválida:\n${problems.map(problem => `- ${problem}`).join('\n')}`)
	process.exit(1)
}

export const config = readConfig()
