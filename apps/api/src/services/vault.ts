import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { config } from '../config'

const ALGORITHM = 'aes-256-gcm'
const IV_BYTES = 12
const TAG_BYTES = 16

/** Encrypts Discord tokens and secret variables, and issues the credentials of the bots. */
class Vault {
	/** `<key id>.<iv>.<tag>.<content>`, so that a value stays readable after a new key takes the first place. */
	encrypt(value: string) {
		const { id, key } = config.vaultKeys[0]!
		const iv = randomBytes(IV_BYTES)
		const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES })
		const content = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
		return [id, ...[iv, cipher.getAuthTag(), content].map(part => part.toString('base64url'))].join('.')
	}

	decrypt(envelope: string) {
		const [id, ...parts] = envelope.split('.')
		const [iv, tag, content] = parts.map(part => Buffer.from(part, 'base64url'))
		const key = config.vaultKeys.find(item => item.id === id)?.key
		if (!key) throw new Error(`VAULT_KEYS does not have the key "${id}", needed to read a saved value`)
		const decipher = createDecipheriv(ALGORITHM, key, iv!, { authTagLength: TAG_BYTES }).setAuthTag(tag!)
		return Buffer.concat([decipher.update(content!), decipher.final()]).toString('utf8')
	}

	/** `<bot id>.<version>.<hmac>`. */
	credential(botId: number, version: number) {
		const content = `${botId}.${version}`
		return `${content}.${createHmac('sha256', config.credentialSecret).update(content).digest('base64url')}`
	}

	/** Bot and version of a credential issued here, or null. Whether the version is still valid is in the row of the bot. */
	readCredential(credential: string) {
		const [botId, version] = credential.split('.', 2).map(Number)
		if (!botId || !version) return null
		const received = Buffer.from(credential)
		const expected = Buffer.from(this.credential(botId, version))
		return received.length === expected.length && timingSafeEqual(received, expected) ? { botId, version } : null
	}
}

export const vault = new Vault()
