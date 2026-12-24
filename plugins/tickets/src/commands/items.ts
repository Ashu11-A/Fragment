import type { GroupOption, PluginContext, ValueOption } from '@fragment/plugin-sdk'
import { ApplicationCommandOptionType, MessageFlags, PermissionFlagsBits, type ChatInputCommandInteraction, type InteractionContextType } from 'discord.js'
import type { Template } from '../database/entity/Template'
import type { TemplateService } from '../services/Template'
import type { GuildSubcommand } from '../types/panel'
import { panelOption } from './options'

type GuildContexts = readonly [InteractionContextType.Guild]

interface ItemAction {
	name: 'add' | 'rem'
	description: string
	options: ValueOption<GuildContexts>[]
	/** Sent after `run`. */
	answer: string
	run(panel: Template, options: ChatInputCommandInteraction['options']): Promise<void>
}

/** `category` and `question`: what a panel asks before it opens a ticket. */
export function itemGroups(ctx: PluginContext, panels: TemplateService): GroupOption<GuildContexts>[] {
	const { t } = ctx
	const subcommand = (action: ItemAction) => itemSubcommand(ctx, panels, action)
	return [
		{
			name: 'category',
			description: t('command.category'),
			type: ApplicationCommandOptionType.SubcommandGroup,
			options: [
				subcommand({
					name: 'add',
					description: t('command.category.add'),
					options: [
						{ name: 'emoji', description: t('command.category.emoji'), type: ApplicationCommandOptionType.String, required: true, maxLength: 10 },
						{ name: 'title', description: t('command.category.title'), type: ApplicationCommandOptionType.String, required: true, maxLength: 25 },
					],
					answer: t('category.added'),
					run: (panel, options) => panels.addItem(panel, 'categories', { emoji: options.getString('emoji', true), title: options.getString('title', true) }),
				}),
				subcommand({
					name: 'rem',
					description: t('command.category.rem'),
					options: [itemOption(panels, 'categories', 'category', t('command.category.name'))],
					answer: t('category.removed'),
					run: (panel, options) => panels.removeItem(panel, 'categories', options.getString('category', true)),
				}),
			],
		},
		{
			name: 'question',
			description: t('command.question'),
			type: ApplicationCommandOptionType.SubcommandGroup,
			options: [
				subcommand({
					name: 'add',
					description: t('command.question.add'),
					// 45 is the limit of Discord for the label of a form field.
					options: [{ name: 'title', description: t('command.question.title'), type: ApplicationCommandOptionType.String, required: true, maxLength: 45 }],
					answer: t('question.added'),
					run: (panel, options) => panels.addItem(panel, 'questions', { title: options.getString('title', true) }),
				}),
				subcommand({
					name: 'rem',
					description: t('command.question.rem'),
					options: [itemOption(panels, 'questions', 'question', t('command.question.name'))],
					answer: t('question.removed'),
					run: (panel, options) => panels.removeItem(panel, 'questions', options.getString('question', true)),
				}),
			],
		},
	]
}

function itemSubcommand(ctx: PluginContext, panels: TemplateService, { name, description, options, answer, run }: ItemAction): GuildSubcommand {
	return {
		name,
		description,
		type: ApplicationCommandOptionType.Subcommand,
		permissions: PermissionFlagsBits.Administrator,
		options: [panelOption(ctx), ...options],
		async run(interaction) {
			await interaction.deferReply({ flags: MessageFlags.Ephemeral })
			const panel = await panels.find(interaction.guildId, interaction.options.getString('message_id', true))
			await run(panel, interaction.options)
			await interaction.editReply(answer)
		},
	}
}

/** Suggests the items of the panel already chosen in `message_id`. */
function itemOption(panels: TemplateService, list: 'categories' | 'questions', name: string, description: string): ValueOption<GuildContexts> {
	return {
		name,
		description,
		type: ApplicationCommandOptionType.String,
		required: true,
		async autocomplete({ guildId, options }) {
			const messageId = options.getString('message_id')
			if (!messageId) return []
			const panel = await panels.find(guildId, messageId)
			return panel[list].map(item => ({ name: 'emoji' in item ? `${item.emoji} ${item.title}` : item.title, value: item.title }))
		},
	}
}
