import type { PluginContext } from '@fragment/plugin-sdk'
import { ChannelType, type Guild as DiscordGuild, type User as DiscordUser } from 'discord.js'
import { IsNull, Not } from 'typeorm'
import { Ticket } from '../database/entity/Ticket'
import { renderCall } from '../views/ticket'
import { deleteMessage, findChannel } from './Channel'
import type { TicketService } from './Ticket'

interface Call {
	channelId: string
	isNew: boolean
}

/** The voice call of a ticket, which exists while someone uses it. */
export class CallService {
	private readonly pending = new Map<number, Promise<Call>>()

	constructor(private readonly ctx: PluginContext, private readonly tickets: TicketService) {}

	/** Simultaneous calls share one creation. */
	open({ id }: Ticket, guild: DiscordGuild, user: DiscordUser) {
		const current = this.pending.get(id)
		if (current) return current
		const opening = this.findOrCreate(id, guild, user).finally(() => this.pending.delete(id))
		this.pending.set(id, opening)
		return opening
	}

	/** Deletes the call of a ticket after the last person leaves it. */
	async closeEmpty(guild: DiscordGuild, channelId: string) {
		// `channel.members` leaves out who is not in the cache of members, as happens after a restart.
		if (guild.voiceStates.cache.some(state => state.channelId === channelId)) return
		const tickets = await Ticket.findBy({ guild: { guildId: guild.id }, voice: Not(IsNull()) })
		const ticket = tickets.find(({ voice }) => voice!.id === channelId)
		if (!ticket) return
		await findChannel(guild, channelId)?.delete()
		await Ticket.update(ticket.id, { voice: null })
		await deleteMessage(findChannel(guild, ticket.channelId), ticket.voice!.messageId)
	}

	private async findOrCreate(id: number, guild: DiscordGuild, user: DiscordUser): Promise<Call> {
		const ticket = await Ticket.findOneByOrFail({ id })
		const current = findChannel(guild, ticket.voice?.id ?? null)
		if (current) return { channelId: current.id, isNew: false }
		const channel = findChannel(guild, ticket.channelId)!
		const call = await guild.channels.create({
			name: `🔊-${channel.name}`,
			type: ChannelType.GuildVoice,
			permissionOverwrites: this.tickets.listOverwrites(ticket, guild.id),
			parent: await this.tickets.openCategory(guild, ticket.category.title),
		})
		try {
			const { id: messageId } = await channel.send(renderCall(guild.id, call.id, user, this.ctx.t))
			await Ticket.update(id, { voice: { id: call.id, messageId } })
		} catch (error) {
			// Without the row, nothing would delete the call.
			await call.delete()
			throw error
		}
		return { channelId: call.id, isNew: true }
	}
}
