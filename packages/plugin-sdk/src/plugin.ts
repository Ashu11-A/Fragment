import type { VariableInput } from '@fragment/protocol/manifest'
import type { GatewayIntentsString } from 'discord.js'
import { getMetadataArgsStorage, type MigrationInterface } from 'typeorm'
import type { PluginContext } from './context'
import type { EntityClass, Identity, Schema } from './types/plugin'

/** `plugin-ticket` becomes `ticket`. */
export function pluginKey(name: string) {
	return name.replace(/^plugin-/, '')
}

/**
 * The only id rule: `/<key>/<name>`, and an id that starts with `/` is kept.
 * Messages already posted carry these ids, so changing the rule kills their buttons.
 */
export function componentId(key: string | undefined, name: string) {
	if (name.startsWith('/')) return name
	if (key === undefined) throw unbound()
	return `/${key}/${name}`
}

/**
 * The only table rule: `<key>_<table>`, without repeating a prefix already present.
 * Changing it makes plugins read empty tables.
 */
export function tableName(key: string, entity: EntityClass) {
	const name = tableOf(entity).name ?? entity.name.replace(/([A-Z])/g, '_$1').toLowerCase().replace(/^_/, '')
	return name.startsWith(`${key}_`) ? name : `${key}_${name}`
}

/** Writes the prefixed names where TypeORM reads them. Call it before creating the `DataSource`. */
export function prefixTables(key: string, entities: EntityClass[]) {
	for (const entity of entities) tableOf(entity).name = tableName(key, entity)
}

/** `API_KEY` of `my-plugin` becomes `MY_PLUGIN_API_KEY`. */
export function variableName(key: string, name: string) {
	return `${key.replaceAll('-', '_').toUpperCase()}_${name}`
}

function tableOf(entity: EntityClass) {
	const table = getMetadataArgsStorage().tables.find(item => item.target === entity)
	if (!table) throw new Error(`A classe ${entity.name} não tem @Entity.`)
	return table
}

function unbound() {
	return new Error('O SDK não sabe de qual plugin é este código. Compile o plugin com `fragment build`.')
}

export interface PluginOptions {
	/** SDK versions the plugin works with, such as `^2.0.0`. */
	sdk: string
	/** Plugin key and accepted versions. */
	dependencies?: Record<string, string>
	envs?: readonly VariableInput[]
	/** When absent, the bot deduces them from the events. */
	intents?: readonly GatewayIntentsString[]
	entities?: Schema
	migrations?: (new () => MigrationInterface)[]
	/** Language, key and text. `en` is used when the bot language lacks a key. */
	texts?: Record<string, Record<string, string>>
	setup(ctx: PluginContext): void | Promise<void>
}

export class PluginDefinition {
	/** Set by `bind()` in a subclass for each plugin. */
	static identity?: Identity

	readonly key: string
	readonly name: string
	readonly version: string
	readonly sdk: string
	readonly dependencies: Record<string, string>
	readonly envs: readonly VariableInput[]
	readonly intents?: readonly GatewayIntentsString[]
	readonly entities: Schema
	/** The build adds the files of `src/database/migration` here. */
	readonly migrations: (new () => MigrationInterface)[]
	readonly texts: Record<string, Record<string, string>>
	readonly setup: (ctx: PluginContext) => void | Promise<void>

	constructor(options: PluginOptions) {
		const identity = new.target.identity
		if (!identity) throw unbound()
		this.key = identity.key
		this.name = identity.name
		this.version = identity.version
		this.sdk = options.sdk
		this.dependencies = options.dependencies ?? {}
		this.envs = options.envs ?? []
		this.intents = options.intents
		this.entities = options.entities ?? {}
		this.migrations = [...options.migrations ?? []]
		this.texts = options.texts ?? {}
		this.setup = ctx => options.setup(ctx)
	}
}
