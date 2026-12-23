import { UserError, type Logger, type PluginDefinition, type Registration } from '@fragment/plugin-sdk'
import type { Client, ClientEvents, GatewayIntentsString, Guild } from 'discord.js'
import type { Link } from '../link'
import { Scheduler } from './scheduler'

const messageEvents = ['messageCreate', 'messageUpdate', 'messageDelete', 'messageDeleteBulk'] as const
const reactionEvents = ['messageReactionAdd', 'messageReactionRemove', 'messageReactionRemoveAll', 'messageReactionRemoveEmoji'] as const
const pollEvents = ['messagePollVoteAdd', 'messagePollVoteRemove'] as const

/** Events that Discord sends only with an intent other than `Guilds`, which the bot always uses. */
const intentEvents: Partial<Record<GatewayIntentsString, readonly (keyof ClientEvents)[]>> = {
	GuildMembers: ['guildMemberAdd', 'guildMemberAvailable', 'guildMemberRemove', 'guildMemberUpdate', 'guildMembersChunk', 'userUpdate'],
	GuildModeration: ['guildBanAdd', 'guildBanRemove', 'guildAuditLogEntryCreate'],
	GuildExpressions: [
		'emojiCreate', 'emojiDelete', 'emojiUpdate', 'stickerCreate', 'stickerDelete', 'stickerUpdate',
		'guildSoundboardSoundCreate', 'guildSoundboardSoundDelete', 'guildSoundboardSoundUpdate', 'guildSoundboardSoundsUpdate',
	],
	GuildIntegrations: ['guildIntegrationsUpdate'],
	GuildWebhooks: ['webhooksUpdate', 'webhookUpdate'],
	GuildInvites: ['inviteCreate', 'inviteDelete'],
	GuildVoiceStates: ['voiceStateUpdate', 'voiceChannelEffectSend'],
	GuildPresences: ['presenceUpdate'],
	GuildMessages: messageEvents,
	DirectMessages: messageEvents,
	MessageContent: messageEvents,
	GuildMessageReactions: reactionEvents,
	DirectMessageReactions: reactionEvents,
	GuildMessageTyping: ['typingStart'],
	DirectMessageTyping: ['typingStart'],
	GuildMessagePolls: pollEvents,
	DirectMessagePolls: pollEvents,
	GuildScheduledEvents: [
		'guildScheduledEventCreate', 'guildScheduledEventDelete', 'guildScheduledEventUpdate', 'guildScheduledEventUserAdd', 'guildScheduledEventUserRemove',
	],
	AutoModerationConfiguration: ['autoModerationRuleCreate', 'autoModerationRuleDelete', 'autoModerationRuleUpdate'],
	AutoModerationExecution: ['autoModerationActionExecution'],
}

/** `link` also takes the messages to the activity of the bot. */
export function createLogger(key: string, link?: Link): Logger {
	return {
		info: message => {
			console.info(`[${key}] ${message}`)
			link?.record('info', key, message)
		},
		warn: message => {
			console.warn(`[${key}] ${message}`)
			link?.record('warn', key, message)
		},
		error: (message, ...error) => {
			console.error(`[${key}] ${message}`, ...error)
			link?.record('error', key, [message, ...error.map(describe)].join(' '))
		},
	}
}

export function describe(error: unknown) {
	return error instanceof Error && error.message ? error.message : String(error)
}

/** Everything one plugin has active in the bot. */
export class Scope {
	private readonly scheduler = new Scheduler()
	private readonly removals: (() => void)[] = []
	private readonly greeted = new Set<string>()

	constructor(
		readonly plugin: PluginDefinition,
		readonly registration: Registration,
		private readonly client: Client,
		private readonly logger: Logger,
	) {}

	get intents(): readonly GatewayIntentsString[] {
		if (this.plugin.intents) return this.plugin.intents
		const used = new Set(this.registration.events.map(({ event }) => event))
		return (Object.keys(intentEvents) as GatewayIntentsString[]).filter(intent => intentEvents[intent]?.some(event => used.has(event)))
	}

	/** Throws when both plugins have a command, event or component with the same name. */
	checkNames(other: Scope) {
		const names = new Set(this.names)
		const repeated = other.names.find(name => names.has(name))
		if (repeated) throw new Error(`O plugin "${this.plugin.key}" repete o ${repeated} do plugin "${other.plugin.key}".`)
	}

	private get names() {
		const { commands, events, components } = this.registration
		return [
			...commands.map(({ name }) => `comando "${name}"`),
			...events.map(({ name }) => `evento "${name}"`),
			...components.map(({ type, id }) => `componente "${id}" (${type})`),
		]
	}

	/** Starts listening to the events. The crons wait for `start`. */
	activate() {
		const { crons, events } = this.registration
		for (const cron of crons) this.scheduler.add(cron, () => this.guard(() => cron.exec(cron)))
		for (const data of events) {
			const listener = (...args: ClientEvents[keyof ClientEvents]) => void this.guard(() => data.run(...args))
			if (data.once) this.client.once(data.event, listener)
			else this.client.on(data.event, listener)
			this.removals.push(() => this.client.off(data.event, listener))
		}
	}

	/** Called when the bot is connected. */
	start() {
		this.scheduler.start()
		for (const guild of this.client.guilds.cache.values()) if (guild.available) this.greet(guild)
	}

	/** Calls `onGuild` once for each server, also when the server becomes available again after an outage. */
	greet(guild: Guild) {
		if (this.greeted.has(guild.id)) return
		this.greeted.add(guild.id)
		for (const callback of this.registration.guilds) void this.guard(() => callback(guild))
	}

	/** The bot left the server, so coming back counts as a new one. */
	forget(guild: Guild) {
		this.greeted.delete(guild.id)
	}

	async unload() {
		this.scheduler.stop()
		for (const remove of this.removals) remove()
		for (const callback of this.registration.unloads) await this.guard(callback)
	}

	/** Runs code of the plugin. No error leaves here; `answer` receives the message of a `UserError`. */
	async guard(action: () => unknown, answer?: (message: string) => unknown): Promise<void> {
		try {
			await action()
		} catch (error) {
			// `throw await new DiscordError(...).reply()` throws `undefined`: the user already has the answer.
			if (error === undefined) return
			if (answer && error instanceof UserError) return this.guard(() => answer(error.message))
			this.logger.error('Erro no plugin:', error)
		}
	}
}
