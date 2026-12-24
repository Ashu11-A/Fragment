import { Button, buttonRedirect, type PluginContext } from '@fragment/plugin-sdk'
import { MessageFlags, PermissionFlagsBits } from 'discord.js'
import type { ClaimService } from '../services/Claim'
import type { TicketService } from '../services/Ticket'
import type { TranscriptService } from '../services/Transcript'
import { confirmArchive, sendTranscript } from './archive'

interface Services {
	tickets: TicketService
	claims: ClaimService
	transcripts: TranscriptService
}

/** The buttons of the claim channel. */
export function registerClaim(ctx: PluginContext, { tickets, claims, transcripts }: Services) {
	ctx.component(new Button({
		parser: 'Claim',
		cache: 'cached',
		async onClick(interaction) {
			await interaction.deferReply({ flags: MessageFlags.Ephemeral })
			const { guildId, member, memberPermissions, message } = interaction
			const ticket = await tickets.find(message)
			await claims.claim(ticket, member, memberPermissions)
			await interaction.editReply({
				content: ctx.t('claim.done'),
				components: [buttonRedirect({ guildId, channelId: ticket.channelId, emoji: { name: '🎫' }, label: ctx.t('button.goTicket') })],
			})
		},
	}))
	ctx.component(new Button({
		parser: 'Transcript',
		cache: 'cached',
		onClick: interaction => sendTranscript(ctx, { tickets, transcripts }, interaction),
	}))
	ctx.component(new Button({
		parser: 'Delete',
		cache: 'cached',
		permissions: PermissionFlagsBits.Administrator,
		onClick: interaction => confirmArchive(ctx, tickets, interaction),
	}))
}
