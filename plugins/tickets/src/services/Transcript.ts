import type { PluginContext } from '@fragment/plugin-sdk'
import type { Guild as DiscordGuild } from 'discord.js'
import type { Ticket } from '../database/entity/Ticket'
import { TicketMessage } from '../database/entity/TicketMessage'
import type { Report } from '../types/transcript'
import { renderTranscript } from '../views/transcript'
import { explainDenied, type TeamChannels } from './Channel'

/** The history of a ticket, written from the stored rows, so that it does not need the ticket channel. */
export class TranscriptService {
	constructor(private readonly ctx: PluginContext, private readonly channels: TeamChannels) {}

	/** Resolves only after Discord accepted the message in the logs channel. Returns the id of the last row in the transcript. */
	async send(ticket: Ticket, guild: DiscordGuild, report?: Report) {
		const messages = await TicketMessage.find({ where: { ticket: { id: ticket.id } }, order: { id: 'ASC' } })
		await explainDenied(this.post(ticket, messages, guild, report), this.ctx.t('error.transcript'))
		return messages.at(-1)?.id ?? 0
	}

	private async post(ticket: Ticket, messages: TicketMessage[], guild: DiscordGuild, report?: Report) {
		const channel = await this.channels.open(guild, 'logsId')
		await channel.send(renderTranscript(ticket, messages, guild, report, this.ctx.t))
	}
}
