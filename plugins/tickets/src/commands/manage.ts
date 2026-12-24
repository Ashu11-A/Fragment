import { confirm, UserError, type PluginContext } from '@fragment/plugin-sdk'
import { ApplicationCommandOptionType, MessageFlags, PermissionFlagsBits, type ChatInputCommandInteraction } from 'discord.js'
import { archiveTicket } from '../components/archive'
import { openCall } from '../components/manage'
import { Ticket } from '../database/entity/Ticket'
import type { CallService } from '../services/Call'
import { explainDenied, findChannel } from '../services/Channel'
import type { ClaimService } from '../services/Claim'
import type { TicketService } from '../services/Ticket'
import type { GuildSubcommand } from '../types/panel'

interface Services {
	tickets: TicketService
	claims: ClaimService
	calls: CallService
}

/** Options that the support roles can also use. The others need Administrator. */
const staffOptions = ['add-user', 'remove-user', 'create-call']

/** Actions on tickets already open, and the support roles. Each use runs one option. */
export function manageSubcommand(ctx: PluginContext, services: Services): GuildSubcommand {
	const { t } = ctx
	return {
		name: 'manage',
		description: t('command.manage'),
		type: ApplicationCommandOptionType.Subcommand,
		options: [
			{ name: 'add-user', description: t('command.manage.addUser'), type: ApplicationCommandOptionType.User },
			{
				name: 'remove-user',
				description: t('command.manage.removeUser'),
				type: ApplicationCommandOptionType.String,
				async autocomplete({ channelId }) {
					const ticket = await Ticket.findOneBy({ channelId })
					return ticket?.users.map(({ id, displayName }) => ({ name: displayName, value: id }))
				},
			},
			{ name: 'create-call', description: t('command.manage.createCall'), type: ApplicationCommandOptionType.Boolean },
			{ name: 'del-ticket', description: t('command.manage.deleteTicket'), type: ApplicationCommandOptionType.Boolean },
			{ name: 'del-all-tickets', description: t('command.manage.deleteAll'), type: ApplicationCommandOptionType.Boolean },
			{ name: 'add-role', description: t('command.manage.addRole'), type: ApplicationCommandOptionType.Role },
			{ name: 'remove-role', description: t('command.manage.removeRole'), type: ApplicationCommandOptionType.Role },
		],
		async run(interaction) {
			await interaction.deferReply({ flags: MessageFlags.Ephemeral })
			const { member, memberPermissions, options } = interaction
			const [chosen, ...others] = options.data[0]!.options!.filter(({ value }) => value !== false)
			if (!chosen || others.length) throw new UserError(t('error.option'))
			if (staffOptions.includes(chosen.name)) await services.claims.requireStaff(member, memberPermissions)
			else if (!memberPermissions.has(PermissionFlagsBits.Administrator)) throw new UserError(t('error.permission'))
			await explainDenied(runOption(ctx, services, interaction, chosen.name), t('error.manage'))
		},
	}
}

async function runOption(ctx: PluginContext, { tickets, claims, calls }: Services, interaction: ChatInputCommandInteraction<'cached'>, name: string) {
	const { t } = ctx
	const { channelId, guild, options } = interaction
	switch (name) {
		case 'add-user': {
			const ticket = await tickets.findCurrent(channelId)
			const guest = options.getMember(name)
			if (!guest) throw new UserError(t('error.member'))
			await tickets.addGuest(ticket, guild, guest.user)
			await interaction.editReply(t('guest.added'))
			return
		}
		case 'remove-user': {
			await tickets.removeGuest(await tickets.findCurrent(channelId), guild, options.getString(name, true))
			await interaction.editReply(t('guest.removed'))
			return
		}
		case 'create-call': return await openCall(ctx, calls, interaction, await tickets.findCurrent(channelId))
		case 'del-ticket': return await archiveTicket(ctx, tickets, interaction, await tickets.findCurrent(channelId))
		case 'del-all-tickets': return await archiveAll(ctx, tickets, interaction)
		case 'add-role': {
			await claims.addRole(guild, options.getRole(name, true))
			await interaction.editReply(t('role.added'))
			return
		}
		case 'remove-role': {
			await claims.removeRole(guild, options.getRole(name, true))
			await interaction.editReply(t('role.removed'))
		}
	}
}

async function archiveAll({ t }: PluginContext, tickets: TicketService, interaction: ChatInputCommandInteraction<'cached'>) {
	if (!await confirm(interaction, t('tickets.delete'))) return
	await interaction.editReply({ content: t('tickets.archiving'), embeds: [] })
	const { archived, failed } = await tickets.archiveAll(interaction.guild)
	// In a ticket channel, the reply was deleted with it.
	if (!findChannel(interaction.guild, interaction.channelId)) return
	const failure = failed ? `\n${t('tickets.failed')}: ${failed}. ${t('tickets.retry')}` : ''
	await interaction.editReply(`${t('tickets.archived')}: ${archived}.${failure}`)
}
