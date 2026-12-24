import type { SubcommandOption } from '@fragment/plugin-sdk'
import type { APIEmbed, InteractionContextType } from 'discord.js'
import type { Category, Question, Select, System, TemplateType } from './template'

/** `debug` shows the edit buttons. The names are values of the option `mode` of `/ticket change`. */
export type PanelMode = 'debug' | 'production'

export type EmbedField = 'title' | 'description' | 'thumbnail' | 'image' | 'color'

/** What the message of the panel shows. */
export interface PanelContent {
	embed: APIEmbed
	type: TemplateType
	selects: Select[]
	properties: Record<string, boolean>
	systems: System[]
}

/** Lists of a panel whose items have a title. */
export interface PanelItems {
	selects: Select
	categories: Category
	questions: Question
}

export type GuildSubcommand = SubcommandOption<readonly [InteractionContextType.Guild]>
