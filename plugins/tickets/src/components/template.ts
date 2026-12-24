import { Button, confirm, Modal, StringSelect, type PluginContext } from '@fragment/plugin-sdk'
import { MessageFlags, PermissionFlagsBits } from 'discord.js'
import type { TemplateService } from '../services/Template'
import type { EmbedField } from '../types/panel'
import { renderEmbedForm, renderSelectForm } from '../views/forms'
import { typeButtons } from '../views/panel'

/** Anyone who sees a panel can click its buttons, so every edit action declares the permission. */
const adminOnly = { cache: 'cached', permissions: PermissionFlagsBits.Administrator } as const

const fieldButtons = {
	setTitle: 'title',
	setDescription: 'description',
	setThumbnail: 'thumbnail',
	setImage: 'image',
	setColor: 'color',
} as const satisfies Record<string, EmbedField>

export function registerTemplate(ctx: PluginContext, panels: TemplateService) {
	registerFields(ctx, panels)
	registerOptions(ctx, panels)
	registerModes(ctx, panels)
}

/** Each field has a button that opens a form and the form that saves it, with the same id. */
function registerFields(ctx: PluginContext, panels: TemplateService) {
	for (const [parser, field] of Object.entries(fieldButtons)) {
		ctx.component(new Button({
			parser,
			...adminOnly,
			async onClick(interaction) {
				const { embed } = await panels.find(interaction.guildId, interaction.message.id)
				await interaction.showModal(renderEmbedForm(parser, field, embed, ctx.t))
			},
		}))
		ctx.component(new Modal({
			parser,
			...adminOnly,
			async onSubmit(interaction) {
				await interaction.deferUpdate()
				const panel = await panels.find(interaction.guildId, interaction.message!.id)
				await panels.setFields(panel, { [field]: interaction.fields.getTextInputValue('content') }, 'debug', parser)
			},
		}))
	}
}

function registerOptions(ctx: PluginContext, panels: TemplateService) {
	ctx.component(new Button({
		parser: 'AddSelect',
		...adminOnly,
		async onClick(interaction) {
			await interaction.showModal(renderSelectForm(ctx.t))
		},
	}))
	ctx.component(new Modal({
		parser: 'AddSelect',
		...adminOnly,
		async onSubmit(interaction) {
			await interaction.deferUpdate()
			const { fields, guildId, message } = interaction
			await panels.addItem(await panels.find(guildId, message!.id), 'selects', {
				title: fields.getTextInputValue('title'),
				description: fields.getTextInputValue('description'),
				emoji: fields.getTextInputValue('emoji'),
			})
		},
	}))
	ctx.component(new StringSelect({
		parser: 'EditSelectMenu',
		...adminOnly,
		async onSelect(interaction) {
			await interaction.deferUpdate()
			const panel = await panels.find(interaction.guildId, interaction.message.id)
			await panels.removeItem(panel, 'selects', interaction.values[0]!)
		},
	}))
	ctx.component(new Button({
		parser: 'Category',
		...adminOnly,
		async onClick(interaction) {
			await interaction.reply({ content: ctx.t('category.help'), flags: MessageFlags.Ephemeral })
		},
	}))
	ctx.component(new Button({
		parser: 'MoreDetails',
		...adminOnly,
		async onClick(interaction) {
			await interaction.deferUpdate()
			await panels.toggleDetails(await panels.find(interaction.guildId, interaction.message.id))
			await interaction.followUp({ content: ctx.t('details.about'), flags: MessageFlags.Ephemeral })
		},
	}))
}

function registerModes(ctx: PluginContext, panels: TemplateService) {
	for (const [parser, type] of Object.entries(typeButtons)) {
		ctx.component(new Button({
			parser,
			...adminOnly,
			async onClick(interaction) {
				await interaction.deferUpdate()
				await panels.edit(await panels.find(interaction.guildId, interaction.message.id), { type }, 'debug')
			},
		}))
	}
	for (const [parser, mode] of [['Config', 'debug'], ['Save', 'production']] as const) {
		ctx.component(new Button({
			parser,
			...adminOnly,
			async onClick(interaction) {
				await interaction.deferUpdate()
				await panels.edit(await panels.find(interaction.guildId, interaction.message.id), {}, mode)
			},
		}))
	}
	ctx.component(new Button({
		parser: 'DeleteTemplate',
		...adminOnly,
		async onClick(interaction) {
			await interaction.deferReply({ flags: MessageFlags.Ephemeral })
			const panel = await panels.find(interaction.guildId, interaction.message.id)
			if (!await confirm(interaction, ctx.t('panel.delete'))) return
			await panels.remove(panel)
			await interaction.editReply({ content: ctx.t('panel.deleted'), embeds: [] })
		},
	}))
}
