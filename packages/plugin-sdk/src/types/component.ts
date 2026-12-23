import type { ComponentType } from '@fragment/protocol/manifest'
import type {
	ActionRowBuilder,
	ButtonStyle,
	CacheType,
	ComponentEmojiResolvable,
	MessageComponentInteraction,
	ModalSubmitInteraction,
	PermissionResolvable,
	SelectMenuComponentOptionData,
	TextInputBuilder,
} from 'discord.js'

/** `Ticket/:id` becomes `{ id: string }`. */
export type PathParams<Path extends string> = Path extends `${infer Head}/${infer Rest}`
	? PathParams<Head> & PathParams<Rest>
	: Path extends `:${infer Name}` ? Record<Name, string> : unknown

export type ComponentInteraction = MessageComponentInteraction | ModalSubmitInteraction

export interface ComponentOptions<Path extends string = string, Cache extends CacheType = CacheType> {
	parser: Path
	/** `cached` when absent: the component answers only in servers the bot is in. */
	cache?: Cache
	/** Checked by the bot before the handler. */
	permissions?: PermissionResolvable
}

export interface SelectOptions<Path extends string, Cache extends CacheType, Interaction> extends ComponentOptions<Path, Cache> {
	onSelect(interaction: Interaction, params: PathParams<Path>): Promise<void>
}

export interface ModalOptions<Path extends string, Cache extends CacheType, Interaction> extends ComponentOptions<Path, Cache> {
	onSubmit(interaction: Interaction, params: PathParams<Path>): Promise<void>
}

/** The plain object that `ctx.component` accepted in 1.x. */
export interface ComponentData {
	customId: string
	types: readonly ComponentType[]
	cache?: CacheType
	permissions?: PermissionResolvable
	run(interaction: ComponentInteraction, params: Record<string, string>): Promise<void>
}

export interface ButtonComponentData {
	customId?: string
	style: ButtonStyle
	disabled?: boolean
	emoji?: ComponentEmojiResolvable
	label?: string
	url?: string
}

export interface ModalBuilderData {
	customId: string
	title: string
	components?: ActionRowBuilder<TextInputBuilder>[]
}

export interface StringSelectMenuData {
	customId: string
	options: SelectMenuComponentOptionData[]
	disabled?: boolean
	maxValues?: number
	minValues?: number
	placeholder?: string
}
