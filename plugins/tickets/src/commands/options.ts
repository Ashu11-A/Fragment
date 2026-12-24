import type { PluginContext, ValueOption } from '@fragment/plugin-sdk'
import { ApplicationCommandOptionType, type InteractionContextType } from 'discord.js'
import { Template } from '../database/entity/Template'

/** Limit of Discord for the name of a suggestion. */
const MAX_NAME = 100

/** Asks for a panel by the id of its message and suggests the panels of the server, the last changed first. */
export function panelOption(ctx: PluginContext) {
	return {
		name: 'message_id',
		description: ctx.t('command.message'),
		type: ApplicationCommandOptionType.String,
		required: true,
		async autocomplete({ guildId, locale }) {
			const panels = await Template.find({ where: { guild: { guildId } }, order: { updateAt: 'DESC' } })
			return panels.map(({ messageId, embed, updateAt }) => {
				const date = ` | ${updateAt.toLocaleString(locale)}`
				return { name: (embed.title ?? messageId).slice(0, MAX_NAME - date.length) + date, value: messageId }
			})
		},
	} satisfies ValueOption<readonly [InteractionContextType.Guild]>
}
