import type { ComponentType } from '@fragment/protocol/manifest'
import type { CacheType, Client, ClientEvents, Guild, PermissionResolvable } from 'discord.js'
import type { Command } from './command'
import type { Component } from './component'
import type { Cron } from './cron'
import type { Event } from './event'
import type { CommandContexts, CommandData, CommandType } from './types/command'
import type { ComponentData } from './types/component'
import type { CronData, EventData } from './types/event'
import type { DatabaseRegistry, EntityClass, Schema } from './types/plugin'

export type PluginEnv = Readonly<Record<string, string | undefined>>
export type GuildCallback = (guild: Guild) => void | Promise<void>
export type UnloadCallback = () => void | Promise<void>

export interface Logger {
	info(message: string): void
	warn(message: string): void
	error(message: string, error?: unknown): void
}

export interface PluginContext {
	readonly id: string
	readonly metadata: { name: string, version: string, dependencies: Record<string, string> }
	readonly client: Client
	/** Values of the declared `envs`, by the name written there. */
	readonly env: PluginEnv
	readonly logger: Logger
	command<Type extends CommandType, Contexts extends CommandContexts>(command: Command<Type, Contexts> | CommandData<Type, Contexts>): void
	component(component: Component | ComponentData): void
	event<Name extends keyof ClientEvents>(event: Event<Name> | EventData<Name>): void
	cron<Metadata>(cron: Cron<Metadata> | CronData<Metadata>): void
	/** Called for each server the bot is already in and for each new one. */
	onGuild(callback: GuildCallback): void
	onUnload(callback: UnloadCallback): void
	/** Text of the plugin in the bot language, in English, or the key itself. */
	t(key: string): string
	/** Tables of a plugin listed in `dependencies`. */
	use<Key extends keyof DatabaseRegistry>(key: Key): DatabaseRegistry[Key]
	use<Tables extends Schema>(key: string): Tables
	/** @deprecated Use `entities` in `definePlugin`. */
	registerEntity(entity: EntityClass): void
	/** @deprecated Use `entities` in `definePlugin`. */
	registerSchema(schema: Schema): void
}

/** What the bot gives to a plugin. */
export interface PluginHost {
	readonly client: Client
	readonly env: PluginEnv
	readonly logger: Logger
	readonly language: string
	use(key: string): Schema
}

export interface RegisteredComponent {
	type: ComponentType
	/** With the plugin prefix. */
	id: string
	cache: CacheType
	permissions?: PermissionResolvable
	run: ComponentData['run']
}

/** Everything one plugin registered; unloading it is undoing this. */
export interface Registration {
	commands: CommandData[]
	components: RegisteredComponent[]
	events: EventData[]
	crons: CronData[]
	entities: Schema
	guilds: GuildCallback[]
	unloads: UnloadCallback[]
}
