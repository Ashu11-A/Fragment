import { variable } from '@fragment/protocol/manifest'
import { z } from 'zod'
import type { BotStatus } from '../types/bot'
import { memoryOutput } from './billing'

export const botInput = z.object({ id: z.int() })

export const createBotInput = z.object({
	name: z.string().trim().min(1, 'Dê um nome ao bot.').max(64, 'Use no máximo 64 caracteres.'),
	/** Discord token. */
	token: z.string().trim().min(1, 'Informe o token do bot no Discord.').max(256, 'Este token é longo demais.'),
	/** Without it, the one of the plan. `Entitlements` checks the value. */
	memoryMb: z.int().optional(),
})

/** The limit keeps the encrypted text inside the column. */
const variableValue = z.string().max(8000, 'Use no máximo 8.000 caracteres no valor.')

/** The manifest of the installed version says whether the value is secret. */
export const variableInput = z.object({ plugin: z.string(), name: z.string(), value: variableValue })

export const removePluginInput = z.object({
	/** Key of the plugin. */
	plugin: z.string(),
})
/** To install or update, always to the newest published version. */
export const botPluginInput = removePluginInput.extend({
	/** The one the owner confirmed. Refused when it is no longer the newest. */
	version: z.string(),
	/** By name. A saved value that is not here stays. */
	variables: z.record(z.string(), variableValue),
})

/** Language of Discord, such as `pt-BR`, `fr` or `es-419`. */
export const languageInput = z.object({ language: z.string().regex(/^[a-z]{2}(-([A-Z]{2}|\d{3}))?$/, 'Idioma inválido.') })

/** `Entitlements` checks the value. */
export const memoryInput = z.object({ memoryMb: z.int() })

export const createBotOutput = z.object({ id: z.int() })

const botSummary = z.object({
	id: z.int(),
	name: z.string(),
	/** What the owner asked for. */
	enabled: z.boolean(),
	/** What the node reported. Null until the first report. */
	status: z.enum(['pulling', 'starting', 'running', 'stopped', 'failed']).nullable() satisfies z.ZodType<BotStatus | null>,
	statusReason: z.string().nullable(),
	/** Connected to the API, with the plugins loaded. */
	online: z.boolean(),
	createdAt: z.date(),
})

export const botsOutput = z.array(botSummary)

export const botOutput = botSummary.extend({
	language: z.string(),
	memoryMb: z.int(),
	/** Of the owner. */
	memory: memoryOutput,
	variables: z.array(z.object({
		plugin: z.string(),
		name: z.string(),
		secret: z.boolean(),
		/** Null when secret. */
		value: z.string().nullable(),
	})),
	plugins: z.array(z.object({
		key: z.string(),
		/** The one that goes to the node. After a failed update, the previous one. */
		version: z.string(),
		/** The newest published one, when it is newer than the installed one. */
		newerVersion: z.string().nullable(),
		/** The installed version was withdrawn, and keeps running here. */
		withdrawn: z.boolean(),
		/** Why the last installation or update failed. Null when it worked. */
		failure: z.string().nullable(),
		/** Variables that the installed version asks for. */
		envs: z.array(variable),
	})),
})
