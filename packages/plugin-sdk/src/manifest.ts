import { manifest, type Manifest } from '@fragment/protocol/manifest'
import { Client } from 'discord.js'
import { Command } from './command'
import { Component } from './component'
import type { PluginContext, PluginHost, Registration } from './context'
import { Cron } from './cron'
import { Event } from './event'
import { componentId, tableName, type PluginDefinition } from './plugin'
import type { ComponentData } from './types/component'
import type { EntityClass, Schema } from './types/plugin'

/** The `ctx` of one plugin and the record of what it registers. Nothing outside the record changes. */
export function createContext(plugin: PluginDefinition, host: PluginHost) {
	const registration: Registration = {
		commands: [],
		components: [],
		events: [],
		crons: [],
		entities: { ...plugin.entities },
		guilds: [],
		unloads: [],
	}

	const component = (input: Component | ComponentData) => {
		const { customId, types, cache = 'cached', permissions, run } = input instanceof Component ? toData(input) : input
		for (const type of types) registration.components.push({ type, id: componentId(plugin.key, customId), cache, permissions, run })
	}

	const ctx: PluginContext = {
		id: plugin.name,
		metadata: { name: plugin.name, version: plugin.version, dependencies: plugin.dependencies },
		client: host.client,
		env: host.env,
		logger: host.logger,
		command(input) {
			registration.commands.push(input instanceof Command ? input.data : input)
			if (input instanceof Command) input.actions.forEach(component)
		},
		component,
		event: input => void registration.events.push(input instanceof Event ? input.data : input),
		cron: input => void registration.crons.push(input instanceof Cron ? input.data : input),
		onGuild: callback => void registration.guilds.push(callback),
		onUnload: callback => void registration.unloads.push(callback),
		t: key => plugin.texts[host.language]?.[key] ?? plugin.texts.en?.[key] ?? key,
		use(key: string) {
			if (key === plugin.key) return registration.entities
			if (!(key in plugin.dependencies)) throw new Error(`Declare "${key}" em dependencies para usar as tabelas dele.`)
			return host.use(key)
		},
		registerEntity(entity: EntityClass) {
			registration.entities[entity.name] = entity
		},
		registerSchema: (schema: Schema) => void Object.assign(registration.entities, schema),
	}
	return { ctx, registration }
}

function toData(component: Component): ComponentData {
	const { parser, cache, permissions } = component.options
	return { customId: parser, types: [component.type], cache, permissions, run: (interaction, params) => component.run(interaction, params) }
}

/** Runs `setup` with a client that never connects and describes what the plugin registers. */
export async function inspect(plugin: PluginDefinition): Promise<Manifest> {
	const client = new Client({ intents: [] })
	const ignore = () => undefined
	const { ctx, registration } = createContext(plugin, {
		client,
		env: {},
		logger: { info: ignore, warn: ignore, error: ignore },
		language: 'en',
		use: () => ({}),
	})
	try {
		await plugin.setup(ctx)
	} finally {
		await client.destroy()
	}
	return manifest.parse({
		key: plugin.key,
		version: plugin.version,
		sdk: plugin.sdk,
		dependencies: plugin.dependencies,
		envs: plugin.envs,
		intents: plugin.intents ?? [],
		commands: registration.commands.map(command => command.name),
		events: registration.events.map(event => event.name),
		crons: registration.crons.map(cron => cron.name),
		components: registration.components.map(({ type, id }) => ({ type, id })),
		tables: Object.values(registration.entities).map(entity => tableName(plugin.key, entity)),
	})
}
