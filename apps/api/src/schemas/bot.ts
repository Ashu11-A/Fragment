import { pluginKey } from '@fragment/protocol/bot'
import { z } from 'zod'
import type { BotStatus } from '../types/bot'

export const botInput = z.object({ id: z.int() })

export const createBotInput = z.object({
	name: z.string().trim().min(1, 'Dê um nome ao bot.').max(64, 'Use no máximo 64 caracteres.'),
	/** Discord token. */
	token: z.string().trim().min(1, 'Informe o token do bot no Discord.').max(256, 'Este token é longo demais.'),
})

export const variableInput = z.object({
	plugin: z.string().refine(
		key => pluginKey.safeParse(key).success,
		'Na chave do plugin, use no máximo 64 caracteres: letras minúsculas sem acento, números e hífens, como em meu-plugin.',
	),
	name: z.string().min(1).max(128, 'Use no máximo 128 caracteres no nome.'),
	/** The limit keeps the encrypted text inside the column. */
	value: z.string().max(8000, 'Use no máximo 8.000 caracteres no valor.'),
	/** A secret value is encrypted and never comes back. */
	secret: z.boolean(),
})

/** Language of Discord, such as `pt-BR`, `fr` or `es-419`. */
export const languageInput = z.object({ language: z.string().regex(/^[a-z]{2}(-([A-Z]{2}|\d{3}))?$/, 'Idioma inválido.') })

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
	variables: z.array(z.object({
		plugin: z.string(),
		name: z.string(),
		secret: z.boolean(),
		/** Null when secret. */
		value: z.string().nullable(),
	})),
})
