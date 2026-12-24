import type { PluginContext } from '@fragment/plugin-sdk'
import { ApplicationCommandOptionType, Colors, MessageFlags, PermissionFlagsBits } from 'discord.js'
import type { TemplateService } from '../services/Template'
import type { EmbedField, GuildSubcommand, PanelMode } from '../types/panel'
import { panelOption } from './options'

const fieldNames = ['title', 'description', 'thumbnail', 'image', 'color'] as const satisfies EmbedField[]

/** `template` and `change`: create, edit and delete a panel. */
export function panelSubcommands(ctx: PluginContext, panels: TemplateService): GuildSubcommand[] {
	const { t } = ctx
	return [
		{
			name: 'template',
			description: t('command.template'),
			type: ApplicationCommandOptionType.Subcommand,
			permissions: PermissionFlagsBits.Administrator,
			options: [
				{ name: 'title_create', description: t('command.template.title'), type: ApplicationCommandOptionType.String, maxLength: 256 },
				{ name: 'description_create', description: t('command.template.description'), type: ApplicationCommandOptionType.String, maxLength: 4000 },
			],
			async run(interaction) {
				await interaction.deferReply({ flags: MessageFlags.Ephemeral })
				const { options } = interaction
				await panels.create(interaction.channel!, options.getString('title_create'), options.getString('description_create'))
				await interaction.editReply(t('panel.created'))
			},
		},
		{
			name: 'change',
			description: t('command.change'),
			type: ApplicationCommandOptionType.Subcommand,
			permissions: PermissionFlagsBits.Administrator,
			options: [
				panelOption(ctx),
				{
					name: 'mode',
					description: t('command.change.mode'),
					type: ApplicationCommandOptionType.String,
					choices: [
						{ name: t('command.change.mode.debug'), value: 'debug' },
						{ name: t('command.change.mode.production'), value: 'production' },
					],
				},
				{ name: 'title', description: t('command.change.title'), type: ApplicationCommandOptionType.String, maxLength: 256 },
				{ name: 'description', description: t('command.change.description'), type: ApplicationCommandOptionType.String, maxLength: 4000 },
				{ name: 'thumbnail', description: t('command.change.thumbnail'), type: ApplicationCommandOptionType.String, maxLength: 2048 },
				{ name: 'image', description: t('command.change.image'), type: ApplicationCommandOptionType.String, maxLength: 2048 },
				{
					name: 'color',
					description: t('command.change.color'),
					type: ApplicationCommandOptionType.String,
					async autocomplete() {
						return Object.entries(Colors).filter(([name]) => !name.includes('Dark')).map(([name, value]) => ({ name, value: String(value) }))
					},
				},
				{ name: 'delete', description: t('command.change.delete'), type: ApplicationCommandOptionType.Boolean },
			],
			async run(interaction) {
				await interaction.deferReply({ flags: MessageFlags.Ephemeral })
				const { guildId, options } = interaction
				const panel = await panels.find(guildId, options.getString('message_id', true))
				if (options.getBoolean('delete')) {
					await panels.remove(panel)
					await interaction.editReply(t('panel.deleted'))
					return
				}
				const fields = Object.fromEntries(fieldNames.flatMap(name => {
					const text = options.getString(name)
					return text === null ? [] : [[name, text]]
				}))
				await panels.setFields(panel, fields, options.getString('mode') as PanelMode | null ?? 'production')
				await interaction.editReply(t('panel.changed'))
			},
		},
	]
}
