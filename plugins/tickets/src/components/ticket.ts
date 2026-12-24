import { Button, buttonRedirect, Modal, StringSelect, UserError, type PluginContext } from '@fragment/plugin-sdk'
import { MessageFlags, PermissionFlagsBits, type ButtonInteraction, type ModalSubmitInteraction, type StringSelectMenuInteraction } from 'discord.js'
import type { Template } from '../database/entity/Template'
import type { CallService } from '../services/Call'
import type { ClaimService } from '../services/Claim'
import type { TemplateService } from '../services/Template'
import type { TicketService } from '../services/Ticket'
import type { TranscriptService } from '../services/Transcript'
import type { TicketForm } from '../types/opening'
import { renderReportForm } from '../views/forms'
import { readTicketForm, renderCategories, renderTicketForm } from '../views/opening'
import { renderActions } from '../views/ticket'
import { archiveTicket, confirmArchive, sendTranscript } from './archive'
import { runStaffAction } from './manage'

type PanelInteraction = ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>

interface Services {
	panels: TemplateService
	tickets: TicketService
	claims: ClaimService
	transcripts: TranscriptService
	calls: CallService
}

export function registerTicket(ctx: PluginContext, services: Services) {
	registerPanel(ctx, services)
	registerForms(ctx, services)
	registerControls(ctx, services)
	registerArchive(ctx, services)
}

/** What a member uses in the message of a panel. */
function registerPanel(ctx: PluginContext, services: Services) {
	const { panels } = services
	ctx.component(new Button({
		parser: 'Open',
		cache: 'cached',
		async onClick(interaction) {
			const panel = await panels.find(interaction.guildId, interaction.message.id)
			if (panel.categories.length) await interaction.reply({ components: renderCategories(panel, ctx.t), flags: MessageFlags.Ephemeral })
			else await startTicket(ctx, services, interaction, panel)
		},
	}))
	ctx.component(new StringSelect({
		parser: 'SelectCategory',
		cache: 'cached',
		async onSelect(interaction) {
			const [messageId, choice] = interaction.values[0]!.split('_') as [string, string]
			await startTicket(ctx, services, interaction, await panels.find(interaction.guildId, messageId), choice)
		},
	}))
	ctx.component(new StringSelect({
		parser: 'SelectMenu',
		cache: 'cached',
		async onSelect(interaction) {
			const { guildId, memberPermissions, message, values } = interaction
			const choice = values[0]!
			if (choice !== 'config') {
				await startTicket(ctx, services, interaction, await panels.find(guildId, message.id), choice)
				return
			}
			// The same menu opens tickets, so the component cannot declare the permission.
			if (!memberPermissions.has(PermissionFlagsBits.Administrator)) throw new UserError(ctx.t('error.permission'))
			await interaction.deferUpdate()
			await panels.edit(await panels.find(guildId, message.id), {}, 'debug')
		},
	}))
}

/** Each form has two ids: the fixed one, sent from the message of the panel, and the one that also carries the choice. */
function registerForms(ctx: PluginContext, services: Services) {
	const { panels } = services
	for (const parser of ['ModalOpen', 'MoreDetails'] as const) {
		ctx.component(new Modal({
			parser,
			cache: 'cached',
			async onSubmit(interaction) {
				const panel = await panels.find(interaction.guildId, interaction.message!.id)
				await createTicket(ctx, services, interaction, panel, readTicketForm(interaction.fields))
			},
		}))
		ctx.component(new Modal({
			parser: `${parser}/:messageId/:choice`,
			cache: 'cached',
			async onSubmit(interaction, { messageId, choice }) {
				const panel = await panels.find(interaction.guildId, messageId)
				await createTicket(ctx, services, interaction, panel, readTicketForm(interaction.fields), choice)
			},
		}))
	}
}

/** The buttons of the first message of a ticket. `Switch` is also in the claim channel. */
function registerControls(ctx: PluginContext, { tickets, claims }: Services) {
	ctx.component(new Button({
		parser: 'Switch',
		cache: 'cached',
		async onClick(interaction) {
			await interaction.deferUpdate()
			const { guild, message, user } = interaction
			const ticket = await tickets.find(message)
			await tickets.toggle(ticket, guild, user)
			await claims.publish(ticket, guild)
		},
	}))
	ctx.component(new Button({
		parser: 'Panel',
		cache: 'cached',
		async onClick(interaction) {
			const { member, memberPermissions } = interaction
			const viewer = { isAdmin: memberPermissions.has(PermissionFlagsBits.Administrator), isStaff: await claims.isStaff(member, memberPermissions) }
			await interaction.reply({ components: renderActions(viewer, ctx.t), flags: MessageFlags.Ephemeral })
		},
	}))
}

/** What deletes a ticket from its own channel, and the menu of the button `Panel`. */
function registerArchive(ctx: PluginContext, services: Services) {
	const { tickets, transcripts } = services
	ctx.component(new Button({
		parser: 'Close',
		cache: 'cached',
		onClick: interaction => confirmArchive(ctx, tickets, interaction),
	}))
	ctx.component(new Button({
		parser: 'Close-With-Question',
		cache: 'cached',
		async onClick(interaction) {
			await interaction.showModal(renderReportForm(ctx.t))
		},
	}))
	ctx.component(new Modal({
		parser: 'Close-Question-Submit',
		cache: 'cached',
		async onSubmit(interaction) {
			await interaction.deferReply({ flags: MessageFlags.Ephemeral })
			const { fields, message } = interaction
			await archiveTicket(ctx, tickets, interaction, await tickets.find(message!), {
				observation: fields.getTextInputValue('observation'),
				reason: fields.getTextInputValue('reason'),
			})
		},
	}))
	ctx.component(new StringSelect({
		parser: 'PanelSelect',
		cache: 'cached',
		async onSelect(interaction) {
			switch (interaction.values[0]) {
				case 'Transcript': return await sendTranscript(ctx, { tickets, transcripts }, interaction)
				case 'Delete': return await confirmArchive(ctx, tickets, interaction)
				default: return await runStaffAction(ctx, services, interaction)
			}
		},
	}))
}

/** Asks for the form of the panel, or opens the ticket when it has none. */
async function startTicket(ctx: PluginContext, services: Services, interaction: PanelInteraction, panel: Template, choice?: string) {
	if (services.tickets.hasForm(panel)) await interaction.showModal(renderTicketForm(panel, choice, ctx.t))
	else await createTicket(ctx, services, interaction, panel, { answers: [] }, choice)
}

async function createTicket(ctx: PluginContext, { tickets, claims }: Services, interaction: PanelInteraction | ModalSubmitInteraction<'cached'>, panel: Template, form: TicketForm, choice?: string) {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral })
	const { guild, guildId, user } = interaction
	const ticket = await tickets.open(guild, user, panel, form, choice === undefined ? undefined : tickets.findChoice(panel, choice))
	await interaction.editReply({
		content: ctx.t('ticket.created'),
		components: [buttonRedirect({ guildId, channelId: ticket.channelId, emoji: { name: '🎫' }, label: ctx.t('button.goTicket') })],
	})
	await claims.publish(ticket, guild)
}
