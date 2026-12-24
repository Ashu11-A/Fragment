import { confirm, type PluginContext } from '@fragment/plugin-sdk'
import { MessageFlags, type ButtonInteraction, type ChatInputCommandInteraction, type ModalSubmitInteraction, type StringSelectMenuInteraction } from 'discord.js'
import type { Ticket } from '../database/entity/Ticket'
import type { TicketService } from '../services/Ticket'
import type { TranscriptService } from '../services/Transcript'
import type { Report } from '../types/transcript'

type ActionInteraction = ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>

/** Saves the history of a ticket that goes on. */
export async function sendTranscript({ t }: PluginContext, { tickets, transcripts }: { tickets: TicketService, transcripts: TranscriptService }, interaction: ActionInteraction) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral })
	await transcripts.send(await tickets.find(interaction.message), interaction.guild)
	await interaction.editReply({ content: t('transcript.sent') })
}

export async function confirmArchive(ctx: PluginContext, tickets: TicketService, interaction: ActionInteraction) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral })
	const ticket = await tickets.find(interaction.message)
	if (await confirm(interaction, ctx.t('ticket.delete'))) await archiveTicket(ctx, tickets, interaction, ticket)
}

/** Expects a deferred interaction. */
export async function archiveTicket({ t }: PluginContext, tickets: TicketService, interaction: ActionInteraction | ModalSubmitInteraction<'cached'> | ChatInputCommandInteraction<'cached'>, ticket: Ticket, report?: Report) {
	await interaction.editReply({ content: t('ticket.archiving'), embeds: [] })
	await tickets.archive(ticket, interaction.guild, report)
	// In the ticket channel, the reply was deleted with it.
	if (interaction.channelId !== ticket.channelId) await interaction.editReply({ content: t('ticket.archived') })
}
