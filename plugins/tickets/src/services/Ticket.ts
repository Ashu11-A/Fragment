import { UserError, type PluginContext } from '@fragment/plugin-sdk'
import { ChannelType, Colors, OverwriteType, type Guild as DiscordGuild, type Message, type OverwriteData, type TextChannel, type User as DiscordUser } from 'discord.js'
import { Claim } from '../database/entity/Claim'
import { Guild } from '../database/entity/Guild'
import type { Template } from '../database/entity/Template'
import { Ticket } from '../database/entity/Ticket'
import { TicketMessage } from '../database/entity/TicketMessage'
import type { Choice, TicketContent, TicketForm } from '../types/opening'
import type { AuthorRole } from '../types/ticket'
import type { Report } from '../types/transcript'
import { renderNotice, renderTicket } from '../views/ticket'
import { deleteMessage, explainDenied, findChannel, publishMessage } from './Channel'
import type { TranscriptService } from './Transcript'

const defaultCategory = { emoji: '🎫', title: 'Tickets' }

/** Limit of channels in a Discord category. */
const categorySize = 50

const memberPermissions = ['ViewChannel', 'SendMessages', 'AttachFiles', 'AddReactions', 'ReadMessageHistory'] as const

/** Rules of the tickets and of who sees their channels. */
export class TicketService {
	private readonly archiving = new Map<number, Promise<void>>()

	constructor(private readonly ctx: PluginContext, private readonly transcripts: TranscriptService) {}

	/** The ticket of the channel of the message, or the one that the message shows in the claim channel. */
	async find({ id, channelId }: Message) {
		const ticket = await Ticket.findOne({ where: [{ channelId }, { claim: { messageId: id } }], relations: { claim: true } })
		if (!ticket) throw new UserError(this.ctx.t('error.ticket'))
		return ticket
	}

	/** The ticket whose conversation is in the channel. */
	async findCurrent(channelId: string) {
		const ticket = await Ticket.findOneBy({ channelId })
		if (!ticket) throw new UserError(this.ctx.t('error.channel'))
		return ticket
	}

	/** The questions of the panel always appear, also when the panel has no form of its own. */
	hasForm({ type, questions, systems }: Template) {
		return type === 'modal' || questions.length > 0 || systems.some(({ name, isEnabled }) => name === 'MoreDetails' && isEnabled)
	}

	/** The item of the panel at the position that the member chose. */
	findChoice({ type, selects, categories }: Template, index: string): Choice {
		const choice = (type === 'select' ? selects : categories)[Number(index)]
		if (!choice) throw new UserError(this.ctx.t('error.choice'))
		return choice
	}

	open(guild: DiscordGuild, owner: DiscordUser, panel: Template, form: TicketForm, choice?: Choice) {
		return explainDenied(this.create(guild, owner, panel, form, choice), this.ctx.t('error.open'))
	}

	/** Closes an open ticket and opens a closed one. The channel and the rows stay. */
	async toggle(ticket: Ticket, guild: DiscordGuild, user: DiscordUser) {
		const { t } = this.ctx
		ticket.closed = !ticket.closed
		const message = t(ticket.closed ? 'ticket.closed' : 'ticket.reopened')
		ticket.events.push({ user: { id: user.id, name: user.username }, message, date: new Date().toISOString() })
		// The conversation may go on after an archive that stopped halfway, so the next one sends the transcript again.
		await Ticket.update(ticket.id, { closed: ticket.closed, events: ticket.events, transcriptSent: false })
		const channel = findChannel(guild, ticket.channelId)
		if (!channel) return
		await this.publish(ticket, channel)
		await channel.send(renderNotice(message, user, ticket.closed ? Colors.Red : Colors.Green))
	}

	/** Writes one row and leaves the ticket alone, so that two messages at the same time both stay. */
	async recordMessage({ id, channelId, author, content, createdAt }: Message) {
		const ticket = await Ticket.findOneBy({ channelId })
		if (!ticket) return
		await TicketMessage.insert({
			ticket: { id: ticket.id },
			messageId: id,
			authorId: author.id,
			authorName: author.username,
			role: this.findRole(ticket, author.id),
			content,
			createAt: createdAt,
		})
		// A transcript already sent lacks this message. The row read above may be older than the mark.
		await Ticket.update({ id: ticket.id, transcriptSent: true }, { transcriptSent: false })
	}

	/** The text stays for the transcript. */
	async markDeleted(messageId: string) {
		await TicketMessage.update({ messageId }, { deleted: true })
	}

	/** Posts the first message of a ticket again after someone deletes it. */
	async restoreMessage(messageId: string, guild: DiscordGuild) {
		const ticket = await Ticket.findOneBy({ messageId })
		const channel = ticket && findChannel(guild, ticket.channelId)
		if (channel) await this.publish(ticket, channel)
	}

	/** Sends the transcript and deletes the ticket. Simultaneous calls share one run, and a run that failed can be repeated. */
	archive({ id }: Ticket, guild: DiscordGuild, report?: Report) {
		const current = this.archiving.get(id)
		if (current) return current
		const running = this.runArchive(id, guild, report).finally(() => this.archiving.delete(id))
		this.archiving.set(id, running)
		return running
	}

	/** Goes on when one ticket fails, which keeps that ticket whole. */
	async archiveAll(guild: DiscordGuild) {
		const tickets = await Ticket.findBy({ guild: { guildId: guild.id } })
		let failed = 0
		for (const ticket of tickets) {
			try {
				await this.archive(ticket, guild)
			} catch (error) {
				failed++
				this.ctx.logger.error(`Ticket ${ticket.id} was not archived`, error)
			}
		}
		return { archived: tickets.length - failed, failed }
	}

	/** The channel comes first, so that a refusal of Discord leaves the row as it was. */
	async addGuest(ticket: Ticket, guild: DiscordGuild, user: DiscordUser) {
		const people = [ticket.ownerId, ...[...ticket.team, ...ticket.users].map(({ id }) => id)]
		if (people.includes(user.id)) throw new UserError(this.ctx.t('error.guest.repeated'))
		const allowed = Object.fromEntries(memberPermissions.map(name => [name, true]))
		for (const channel of this.listChannels(ticket, guild)) await channel.permissionOverwrites.edit(user, allowed)
		// One statement reads and writes the list, so that two guests added at the same time both stay.
		await Ticket.createQueryBuilder()
			.update()
			.set({ users: () => 'json_insert(users, \'$[#]\', json(:guest))' })
			.where('id = :id AND NOT EXISTS (SELECT 1 FROM json_each(users) WHERE json_extract(value, \'$.id\') = :guestId)')
			.setParameters({ id: ticket.id, guestId: user.id, guest: JSON.stringify({ id: user.id, name: user.username, displayName: user.displayName }) })
			.execute()
	}

	async removeGuest({ id, users, team, ...ticket }: Ticket, guild: DiscordGuild, guestId: string) {
		if (!users.some(user => user.id === guestId)) throw new UserError(this.ctx.t('error.guest'))
		// A guest who claimed the ticket keeps the access of the team.
		if (!team.some(user => user.id === guestId)) {
			for (const channel of this.listChannels(ticket, guild)) await channel.permissionOverwrites.delete(guestId)
		}
		await Ticket.createQueryBuilder()
			.update()
			.set({ users: () => '(SELECT json_group_array(json(value)) FROM json_each(users) WHERE json_extract(value, \'$.id\') <> :guestId)' })
			.where('id = :id', { id, guestId })
			.execute()
	}

	/** Gives access to the channels to who is in the row, and removes it from everyone else. */
	async updateAccess(ticket: Ticket, guild: DiscordGuild) {
		for (const channel of this.listChannels(ticket, guild)) await channel.permissionOverwrites.set(this.listOverwrites(ticket, guild.id))
	}

	/** Shows the current state of the ticket in its first message. */
	private async publish(ticket: Ticket, channel: TextChannel) {
		const messageId = await publishMessage(channel, ticket.messageId, renderTicket(ticket, channel.guild, this.ctx.t))
		if (messageId !== ticket.messageId) await Ticket.update(ticket.id, { messageId })
	}

	private findRole({ ownerId, team, users }: Ticket, authorId: string): AuthorRole {
		if (authorId === ownerId) return 'member'
		if (team.some(({ id }) => id === authorId)) return 'team'
		return users.some(({ id }) => id === authorId) ? 'guest' : 'admin'
	}

	/** The order protects the conversation: nothing is deleted before the logs channel has the transcript and the row says so. */
	private async runArchive(id: number, guild: DiscordGuild, report?: Report) {
		// Someone else may have archived the ticket while this user was confirming.
		const ticket = await Ticket.findOne({ where: { id }, relations: { claim: true } })
		if (!ticket) throw new UserError(this.ctx.t('error.ticket'))
		await this.sendTranscript(ticket, guild, report)
		await explainDenied(this.deleteChannels(ticket, guild), this.ctx.t('error.delete'))
		// Messages may arrive until the channel is gone.
		await this.sendTranscript(ticket, guild, report)
		// The messages of the ticket go with its row.
		await Ticket.delete(id)
		if (ticket.claim) await this.deleteClaim(ticket.claim, guild)
	}

	/** Repeats while messages arrive during the send. The mark is set only when the transcript has every row. */
	private async sendTranscript(ticket: Ticket, guild: DiscordGuild, report?: Report) {
		const { id } = ticket
		const newer = TicketMessage.createQueryBuilder('message').select('1').where('message.ticketId = :id AND message.id > :lastId')
		while (await Ticket.existsBy({ id, transcriptSent: false })) {
			const lastId = await this.transcripts.send(ticket, guild, report)
			await Ticket.createQueryBuilder()
				.update()
				.set({ transcriptSent: true })
				.where(`id = :id AND NOT EXISTS (${newer.getQuery()})`, { id, lastId })
				.execute()
		}
	}

	private async deleteChannels(ticket: Ticket, guild: DiscordGuild) {
		for (const channel of this.listChannels(ticket, guild)) await channel.delete()
	}

	/** The row goes first: while it exists, a deleted claim message is posted again. */
	private async deleteClaim({ id, channelId, messageId }: Claim, guild: DiscordGuild) {
		await Claim.delete(id)
		await deleteMessage(findChannel(guild, channelId), messageId)
	}

	private async create(guild: DiscordGuild, owner: DiscordUser, panel: Template, { description, answers }: TicketForm, choice?: Choice) {
		const category = choice ? { emoji: choice.emoji, title: choice.title } : defaultCategory
		const content: TicketContent = {
			ownerId: owner.id,
			title: choice?.title ?? null,
			description: description ?? choice?.description ?? null,
			answers,
			closed: false,
		}
		const channel = await guild.channels.create({
			name: `${category.emoji}-${owner.displayName}`,
			type: ChannelType.GuildText,
			topic: `${this.ctx.t('ticket.topic')} ${owner.username}, ID: ${owner.id}`,
			permissionOverwrites: this.listOverwrites({ ownerId: owner.id, team: [], users: [] }, guild.id),
			parent: await this.openCategory(guild, category.title),
		})
		try {
			const { id: messageId } = await channel.send(renderTicket(content, guild, this.ctx.t))
			const row = await Guild.findOneByOrFail({ guildId: guild.id })
			const { identifiers: [created] } = await Ticket.insert({ ...content, category, guild: row, template: panel, channelId: channel.id, messageId })
			return await Ticket.findOneOrFail({ where: { id: created!.id }, relations: { claim: true } })
		} catch (error) {
			// Without the row, no button of the channel would work.
			await channel.delete()
			throw error
		}
	}

	/** The Discord category with the name, or a new one when it is missing or full. */
	async openCategory(guild: DiscordGuild, name: string) {
		const found = guild.channels.cache.find(channel => channel.type === ChannelType.GuildCategory && channel.name === name && channel.children.cache.size < categorySize)
		return found?.id ?? (await guild.channels.create({ name, type: ChannelType.GuildCategory })).id
	}

	/** The conversation and the voice call, without what was already deleted. */
	private listChannels({ channelId, voice }: Pick<Ticket, 'channelId' | 'voice'>, guild: DiscordGuild) {
		return [findChannel(guild, channelId), findChannel(guild, voice?.id ?? null)].filter(channel => channel !== undefined)
	}

	/** `type` is set because, without the `GuildMembers` intent, the members may not be in the cache. */
	listOverwrites({ ownerId, team, users }: Pick<Ticket, 'ownerId' | 'team' | 'users'>, guildId: string): OverwriteData[] {
		const ids = new Set([ownerId, ...[...team, ...users].map(({ id }) => id)])
		return [
			{ id: guildId, type: OverwriteType.Role, deny: 'ViewChannel' },
			...[...ids].map(id => ({ id, type: OverwriteType.Member, allow: memberPermissions })),
		]
	}
}
