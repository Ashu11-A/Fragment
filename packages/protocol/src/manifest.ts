import { z } from 'zod'
import { pluginKey, text } from './common'

const comparator = String.raw`(\^|~|[<>]=?)?\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?`

export const versionRange = z.string().regex(new RegExp(`^${comparator}( (\\|\\| )?${comparator})*$`))

export const componentType = z.enum([
	'button',
	'select.string',
	'select.user',
	'select.role',
	'select.channel',
	'select.mentionable',
	'modal',
	'modal.component',
])

export const variable = z.strictObject({
	name: text,
	description: z.string(),
	type: z.enum(['string', 'number', 'boolean', 'secret']).default('string'),
	required: z.boolean().default(false),
	default: z.string().nullable().default(null),
}).meta({ id: 'Variable' })

export const manifest = z.strictObject({
	key: pluginKey,
	version: text,
	sdk: versionRange,
	dependencies: z.record(pluginKey, versionRange),
	envs: z.array(variable),
	intents: z.array(text),
	commands: z.array(text),
	events: z.array(text),
	crons: z.array(text),
	components: z.array(z.strictObject({
		type: componentType,
		id: text,
	}).meta({ id: 'ManifestComponent' })),
	tables: z.array(text),
}).meta({ id: 'Manifest' })

export type ComponentType = z.infer<typeof componentType>
export type Variable = z.infer<typeof variable>
/** O que o autor escreve em `envs`: só `name` e `description` são obrigatórios. */
export type VariableInput = z.input<typeof variable>
export type Manifest = z.infer<typeof manifest>
