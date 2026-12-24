import { UserError } from '@fragment/plugin-sdk'
import { ChannelType, DiscordAPIError, PermissionFlagsBits, RESTJSONErrorCodes, type Guild as DiscordGuild, type MessageCreateOptions, type MessageEditOptions, type TextChannel } from 'discord.js'
import { Config } from '../database/entity/Config'
import { Guild } from '../database/entity/Guild'

/** Names of the channels, by the column of `ticket_configs` that stores the id. */
const channelNames = { claimId: '🎫・ticket-claim', logsId: '🎫・ticket-logs' }

type ChannelColumn = keyof typeof channelNames

/** The claim and logs channels of each server, created on first use and again after someone deletes them. */
export class TeamChannels {
	private readonly pending = new Map<string, Promise<TextChannel>>()

	/** Simultaneous calls share one creation. A new channel is visible only to administrators. */
	open(guild: DiscordGuild, column: ChannelColumn) {
		const key = `${guild.id}/${column}`
		const current = this.pending.get(key)
		if (current) return current
		const opening = this.findOrCreate(guild, column).finally(() => this.pending.delete(key))
		this.pending.set(key, opening)
		return opening
	}

	private async findOrCreate(guild: DiscordGuild, column: ChannelColumn) {
		const { configs } = await Guild.findOneOrFail({ where: { guildId: guild.id }, relations: { configs: true } })
		const channel = findChannel(guild, configs[column])
		if (channel) return channel
		const created = await guild.channels.create({
			name: channelNames[column],
			type: ChannelType.GuildText,
			permissionOverwrites: [{ id: guild.id, deny: PermissionFlagsBits.ViewChannel }],
		})
		await Config.update(configs.id, { [column]: created.id })
		return created
	}
}

/** The `Guilds` intent keeps the cache complete, so a channel that is not there was deleted. */
export function findChannel(guild: DiscordGuild, id: string | null) {
	return guild.channels.cache.get(id ?? '') as TextChannel | undefined
}

/** The bot lacks a permission that an administrator of the server can give. */
function isDenied(error: unknown) {
	return error instanceof DiscordAPIError && (error.code === RESTJSONErrorCodes.MissingPermissions || error.code === RESTJSONErrorCodes.MissingAccess)
}

/** Tells the user when the work failed because of a permission of the bot. */
export async function explainDenied<Result>(work: Promise<Result>, message: string) {
	try {
		return await work
	} catch (error) {
		throw isDenied(error) ? new UserError(message) : error
	}
}

/** Edits the message, or posts it again when someone deleted it. Returns the id of the message that stayed. */
export async function publishMessage(channel: TextChannel, messageId: string | undefined, content: MessageCreateOptions & MessageEditOptions) {
	if (messageId) {
		try {
			await channel.messages.edit(messageId, content)
			return messageId
		} catch (error) {
			if (!(error instanceof DiscordAPIError) || error.code !== RESTJSONErrorCodes.UnknownMessage) throw error
		}
	}
	const { id } = await channel.send(content)
	return id
}

/** Someone may have deleted the message, or its channel, before. */
export async function deleteMessage(channel: TextChannel | undefined, messageId: string) {
	try {
		await channel?.messages.delete(messageId)
	} catch (error) {
		if (!(error instanceof DiscordAPIError) || error.code !== RESTJSONErrorCodes.UnknownMessage) throw error
	}
}
