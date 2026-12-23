import { z } from 'zod'
import { event, failure, id, method, pluginKey, success, text } from './common'

export * from './common'

const settings = z.strictObject({
	language: text,
	variables: z.record(pluginKey, z.record(text, z.string())),
})

export const methods = {
	'hello': method('BotHello', 'hello', z.strictObject({
		protocolVersion: id,
		botVersion: text,
		credential: text,
	}), settings.extend({ token: text })),
}

const settingsChanged = event('settings.changed', settings)

export const ready = event('ready', z.strictObject({
	plugins: z.array(z.strictObject({ key: pluginKey, version: text })),
	/** `plugin` é a chave ou, quando o arquivo não tem manifesto válido, o nome do arquivo. */
	failures: z.array(z.strictObject({ plugin: text, reason: text })),
}))

const activity = event('activity', z.strictObject({
	at: z.iso.datetime(),
	level: z.enum(['info', 'warn', 'error']),
	plugin: pluginKey.nullable(),
	message: text,
}))

export const botToApi = z.union([methods.hello.request, ready, activity])
export const apiToBot = z.union([settingsChanged, success, failure])

export type Settings = z.infer<typeof settings>
export type Ready = z.infer<typeof ready>
export type BotToApi = z.infer<typeof botToApi>
export type ApiToBot = z.infer<typeof apiToBot>
