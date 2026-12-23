import { join } from 'node:path'
import { createContext, PluginDefinition, prefixTables, SDK_VERSION, type EntityClass } from '@fragment/plugin-sdk'
import type { Ready, Settings } from '@fragment/protocol/bot'
import { Events, IntentsBitField, type Client, type Guild } from 'discord.js'
import { BaseEntity, type DataSource } from 'typeorm'
import { readVariables } from '../config'
import { Migrator } from '../database/migrator'
import { openSource } from '../database/source'
import type { Link } from '../link'
import type { Config } from '../types/config'
import type { LiveHost, PluginFailure } from '../types/plugin'
import { Publisher } from './publisher'
import { Router } from './router'
import { createLogger, describe, Scope } from './scope'

/** Loads and unloads the plugins. The error of one is listed in `report` and does not stop the others. */
export class Loader {
	/** Loaded plugins by key, dependencies first. */
	private readonly scopes = new Map<string, Scope>()
	/** What each plugin reads in `ctx.env` and `ctx.t`. `apply` changes it. */
	private readonly hosts = new Map<PluginDefinition, LiveHost>()
	/** Received from the API. Absent in local mode. */
	private settings?: Settings
	private failures: PluginFailure[] = []
	private readonly migrator: Migrator
	private source?: DataSource
	private entities: EntityClass[] = []

	constructor(private readonly client: Client, private readonly config: Config, private readonly link?: Link) {
		this.migrator = new Migrator(config.dataFolder)
		const router = new Router(this.scopes)
		// Before the bot is ready, `start` covers the servers it is already in.
		const greet = (guild: Guild) => {
			if (client.isReady()) this.scopes.forEach(scope => scope.greet(guild))
		}
		client.on(Events.InteractionCreate, interaction => void router.route(interaction))
		client.on(Events.GuildCreate, greet)
		client.on(Events.GuildAvailable, greet)
		client.on(Events.GuildDelete, guild => this.scopes.forEach(scope => scope.forget(guild)))
	}

	/** Content of the `ready` message. */
	get report(): Ready['data'] {
		const plugins = Array.from(this.scopes.values(), ({ plugin }) => ({ key: plugin.key, version: plugin.version }))
		return { plugins, failures: this.failures }
	}

	/** `Guilds` is always present: `onGuild` and the components that answer only in cached servers depend on it. */
	get intents() {
		return new IntentsBitField(['Guilds', ...this.scopes.values().flatMap(({ intents }) => intents)])
	}

	/** The loaded plugins read the new values without a restart. */
	apply(settings: Settings) {
		this.settings = settings
		for (const [{ key, envs }, host] of this.hosts) {
			host.language = settings.language
			try {
				Object.assign(host.env, readVariables(key, envs, settings.variables))
			} catch (error) {
				host.logger.error('As variáveis novas não foram aplicadas:', error)
			}
		}
	}

	/** Runs before the connection to Discord. All migrations come before the first `setup`, while no plugin uses the database. */
	async load() {
		const migrated = new Map<string, PluginDefinition>()
		for (const plugin of await this.readFolder()) {
			await this.attempt(plugin.key, async () => {
				if (!Bun.semver.satisfies(SDK_VERSION, plugin.sdk)) throw new Error(`O plugin precisa do SDK ${plugin.sdk}, mas este bot tem o ${SDK_VERSION}.`)
				checkDependencies(plugin, key => migrated.get(key))
				const entities = Object.values(plugin.entities)
				prefixTables(plugin.key, entities)
				await this.migrator.migrate(plugin.key, entities, plugin.migrations)
				migrated.set(plugin.key, plugin)
			})
		}
		await this.useEntities([...migrated.values()].flatMap(({ entities }) => Object.values(entities)))
		for (const plugin of migrated.values()) await this.attempt(plugin.key, () => this.setup(plugin))
	}

	/** Runs after the connection to Discord. */
	async start() {
		await this.publish()
		for (const scope of this.scopes.values()) scope.start()
	}

	/** Also unloads the plugins that depend on it. */
	async unload(key: string) {
		await this.remove(key)
		await this.publish()
	}

	/** The commands stay in Discord, because the bot is expected to come back. */
	async stop() {
		for (const scope of [...this.scopes.values()].reverse()) await scope.unload()
		await this.source?.destroy()
	}

	/** Only in development. Replaces all plugins with the current files of the folder. */
	async reload() {
		await this.stop()
		this.scopes.clear()
		this.hosts.clear()
		this.failures = []
		this.source = undefined
		this.entities = []
		await this.load()
		await this.start()
		if (!new IntentsBitField(this.client.options.intents).has(this.intents)) {
			console.warn('[bot] O plugin passou a usar eventos que exigem novos intents. Reinicie o "fragment dev" para recebê-los.')
		}
	}

	private async readFolder() {
		const plugins = new Map<string, PluginDefinition>()
		const files = await Array.fromAsync(new Bun.Glob('*.js').scan(this.config.pluginsFolder))
		for (const file of files.sort()) {
			await this.attempt(file, async () => {
				const plugin = await readPlugin(join(this.config.pluginsFolder, file))
				if (plugins.has(plugin.key)) throw new Error(`Outro arquivo da pasta já tem o plugin "${plugin.key}".`)
				plugins.set(plugin.key, plugin)
			})
		}
		return sortPlugins(plugins)
	}

	private async setup(plugin: PluginDefinition) {
		checkDependencies(plugin, key => this.scopes.get(key)?.plugin)
		const logger = createLogger(plugin.key, this.link)
		const host = {
			client: this.client,
			env: readVariables(plugin.key, plugin.envs, this.settings?.variables),
			logger,
			language: this.settings?.language ?? this.config.language,
			use: (key: string) => this.scopes.get(key)!.registration.entities,
		}
		const { ctx, registration } = createContext(plugin, host)
		const scope = new Scope(plugin, registration, this.client, logger)
		this.hosts.set(plugin, host)
		try {
			await plugin.setup(ctx)
			for (const other of this.scopes.values()) scope.checkNames(other)
			await this.adoptEntities(scope)
			scope.activate()
		} catch (error) {
			this.hosts.delete(plugin)
			await scope.unload()
			await this.dropEntities(scope)
			throw error
		}
		this.scopes.set(plugin.key, scope)
	}

	private async publish() {
		if (!this.client.isReady()) return
		const refused = await new Publisher(this.client).publish(this.scopes.values())
		if (!refused.length) return
		for (const { key, error } of refused) {
			this.recordFailure(key, error)
			await this.remove(key)
		}
		// Removes the other commands of the refused plugins.
		await this.publish()
	}

	private async remove(key: string) {
		const scope = this.scopes.get(key)
		if (!scope) return
		for (const dependent of [...this.scopes.values()].filter(({ plugin }) => key in plugin.dependencies)) {
			this.recordFailure(dependent.plugin.key, missingDependency(key))
			await this.remove(dependent.plugin.key)
		}
		this.scopes.delete(key)
		this.hosts.delete(scope.plugin)
		await scope.unload()
		await this.dropEntities(scope)
	}

	/** Entities of `registerEntity` are known only after the `setup`. */
	private async adoptEntities({ plugin, registration }: Scope) {
		const added = Object.values(registration.entities).filter(entity => !this.entities.includes(entity))
		if (!added.length) return
		prefixTables(plugin.key, added)
		await this.useEntities([...this.entities, ...added])
	}

	private async dropEntities({ registration }: Scope) {
		const dropped = new Set(Object.values(registration.entities))
		if (dropped.size) await this.useEntities(this.entities.filter(entity => !dropped.has(entity)))
	}

	/**
	 * One connection for all plugins, because SQLite refuses a write while another connection is in a transaction.
	 * The new one opens before the old one closes: if TypeORM refuses an entity, the other plugins keep the old one.
	 */
	private async useEntities(entities: EntityClass[]) {
		const source = await openSource(this.config.dataFolder, { entities })
		for (const entity of this.entities) if (!entities.includes(entity) && isActiveRecord(entity)) entity.useDataSource(null)
		await this.source?.destroy()
		this.source = source
		this.entities = entities
	}

	private async attempt(plugin: string, action: () => Promise<void>) {
		try {
			await action()
		} catch (error) {
			this.recordFailure(plugin, error)
		}
	}

	private recordFailure(plugin: string, error: unknown) {
		createLogger(plugin).error('O plugin não foi carregado:', error)
		this.failures.push({ plugin, reason: describe(error) })
	}
}

/** A 1.x file does not import the SDK, so it is refused without running. */
async function readPlugin(file: string) {
	const imports = new Bun.Transpiler({ loader: 'js' }).scanImports(await Bun.file(file).text())
	if (imports.some(({ path }) => path === '@fragment/plugin-sdk')) {
		// The query makes a reload import the new content.
		const { default: plugin }: { default?: unknown } = await import(`${file}?${Bun.file(file).lastModified}`)
		if (plugin instanceof PluginDefinition) return plugin
	}
	throw new Error('O arquivo não é um plugin desta versão do Fragment. Se for um plugin 1.x, rode "fragment migrate" na pasta dele e compile de novo com "fragment build".')
}

/** Dependencies first. In a cycle, the first plugin comes before its dependency and fails for lacking it. */
function sortPlugins(plugins: Map<string, PluginDefinition>) {
	const sorted = new Set<PluginDefinition>()
	const visited = new Set<string>()
	const visit = (key: string) => {
		const plugin = plugins.get(key)
		if (!plugin || visited.has(key)) return
		visited.add(key)
		Object.keys(plugin.dependencies).forEach(visit)
		sorted.add(plugin)
	}
	for (const key of plugins.keys()) visit(key)
	return sorted
}

function checkDependencies(plugin: PluginDefinition, find: (key: string) => PluginDefinition | undefined) {
	for (const [key, range] of Object.entries(plugin.dependencies)) {
		const dependency = find(key)
		if (!dependency) throw missingDependency(key)
		if (!Bun.semver.satisfies(dependency.version, range)) throw new Error(`O plugin precisa da versão ${range} do plugin "${key}", mas a instalada é a ${dependency.version}.`)
	}
}

function missingDependency(key: string) {
	return new Error(`O plugin depende do plugin "${key}", que não está carregado.`)
}

function isActiveRecord(entity: EntityClass): entity is EntityClass & typeof BaseEntity {
	return entity.prototype instanceof BaseEntity
}
