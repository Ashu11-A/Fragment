import 'reflect-metadata'
import { version } from '../package.json' with { type: 'json' }
import { ButtonBuilder, ModalBuilder, StringSelectMenuBuilder } from './builder'
import { askConfirmation } from './dialog'
import { Plugin, readDatabase, YouSure } from './legacy'
import { componentId, PluginDefinition, pluginKey, type PluginOptions } from './plugin'
import type { AnyInteraction } from './types/interaction'
import type { DatabaseRegistry } from './types/plugin'

/**
 * Everything that depends on which plugin is running, tied to one plugin. The build replaces the SDK
 * import by this result, so ids stay right after an `await` and inside collector callbacks.
 */
export function bind(source?: { name: string, version: string }) {
	const identity = source && { key: pluginKey(source.name), name: source.name, version: source.version }
	const key = identity?.key

	class BoundDefinition extends PluginDefinition {
		static override identity = identity
	}
	class BoundPlugin extends Plugin {
		static override identity = identity
	}
	return {
		definePlugin: (options: PluginOptions) => new BoundDefinition(options),
		/** Full id of a component, for discord.js builders that the SDK does not wrap. */
		customId: (name: string) => componentId(key, name),
		confirm: (interaction: AnyInteraction, title?: string) => askConfirmation(key, interaction, title),
		/** @deprecated Use `ctx.use`. Leaves in version 3. */
		useDatabase: <Key extends keyof DatabaseRegistry>(plugin: Key) => readDatabase(BoundPlugin, plugin),
		Plugin: BoundPlugin,
		ButtonBuilder: class extends ButtonBuilder {
			static override key = key
		},
		ModalBuilder: class extends ModalBuilder {
			static override key = key
		},
		StringSelectMenuBuilder: class extends StringSelectMenuBuilder {
			static override key = key
		},
		YouSure: class extends YouSure {
			static override key = key
		},
	}
}

export const { definePlugin, customId, confirm, useDatabase } = bind()
export const SDK_VERSION = version

export { ButtonBuilder, ModalBuilder, StringSelectMenuBuilder, ActionDrawer, buttonRedirect } from './builder'
export { Command } from './command'
export { Button, ChannelSelect, Component, MentionableSelect, Modal, ModalComponent, ResponderType, RoleSelect, StringSelect, UserSelect } from './component'
export { Cron } from './cron'
export { UserError } from './dialog'
export { Event } from './event'
export { checkHexCor, checkURL, DiscordError, Plugin, YouSure } from './legacy'
export { createContext, inspect } from './manifest'
export { componentId, PluginDefinition, pluginKey, prefixTables, tableName, variableName, type PluginOptions } from './plugin'

// `export *` is what lets a plugin extend `DatabaseRegistry` with `declare module`.
export type * from './context'
export type * from './types/command'
export type * from './types/component'
export type * from './types/event'
export type * from './types/interaction'
export type * from './types/plugin'
