import { StringSelect, UserError, UserSelect, type PluginContext } from '@fragment/plugin-sdk'
import { MessageFlags, type ChatInputCommandInteraction, type StringSelectMenuInteraction } from 'discord.js'
import type { Ticket } from '../database/entity/Ticket'
import type { CallService } from '../services/Call'
import { explainDenied } from '../services/Channel'
import type { ClaimService } from '../services/Claim'
import type { TicketService } from '../services/Ticket'
import { renderGuests } from '../views/guest'
import { renderCallLink } from '../views/ticket'

interface Services {
	tickets: TicketService
	claims: ClaimService
	calls: CallService
}

/** The menus that choose who enters and who leaves a ticket. */
export function registerGuests(ctx: PluginContext, { tickets, claims }: Omit<Services, 'calls'>) {
	const { t } = ctx
	ctx.component(new UserSelect({
		parser: 'AddUser',
		cache: 'cached',
		async onSelect(interaction) {
			await interaction.deferUpdate()
			const { guild, member, memberPermissions, members, message } = interaction
			await claims.requireStaff(member, memberPermissions)
			const guest = members.first()
			if (!guest) throw new UserError(t('error.member'))
			await explainDenied(tickets.addGuest(await tickets.find(message), guild, guest.user), t('error.manage'))
			await interaction.editReply({ content: t('guest.added'), components: [] })
		},
	}))
	ctx.component(new StringSelect({
		parser: 'RemoveUser',
		cache: 'cached',
		async onSelect(interaction) {
			await interaction.deferUpdate()
			const { guild, member, memberPermissions, message, values } = interaction
			await claims.requireStaff(member, memberPermissions)
			await explainDenied(tickets.removeGuest(await tickets.find(message), guild, values[0]!), t('error.manage'))
			await interaction.editReply({ content: t('guest.removed'), components: [] })
		},
	}))
}

/** The actions of the menu of the ticket that only the staff can use. */
export async function runStaffAction(ctx: PluginContext, { tickets, claims, calls }: Services, interaction: StringSelectMenuInteraction<'cached'>) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral })
	const { member, memberPermissions, message, values } = interaction
	await claims.requireStaff(member, memberPermissions)
	const ticket = await tickets.find(message)
	switch (values[0]) {
		case 'CreateCall': return await openCall(ctx, calls, interaction, ticket)
		case 'AddUser': {
			await interaction.editReply({ components: renderGuests('AddUser', ticket.users, ctx.t) })
			return
		}
		case 'RemoveUser': {
			if (!ticket.users.length) throw new UserError(ctx.t('error.guests'))
			await interaction.editReply({ components: renderGuests('RemoveUser', ticket.users, ctx.t) })
		}
	}
}

/** Expects a deferred interaction. */
export async function openCall({ t }: PluginContext, calls: CallService, interaction: StringSelectMenuInteraction<'cached'> | ChatInputCommandInteraction<'cached'>, ticket: Ticket) {
	const { guild, guildId, user } = interaction
	const { channelId, isNew } = await explainDenied(calls.open(ticket, guild, user), t('error.manage'))
	await interaction.editReply({ content: t(isNew ? 'call.created' : 'call.exists'), components: [renderCallLink(guildId, channelId, t)] })
}
