import type {
	ApplicationCommandOptionAllowedChannelTypes,
	ApplicationCommandOptionChoiceData,
	ApplicationCommandOptionType,
	ApplicationCommandType,
	AutocompleteInteraction,
	BaseApplicationCommandData,
	CacheType,
	ChatInputCommandInteraction,
	InteractionContextType,
	LocalizationMap,
	MessageContextMenuCommandInteraction,
	PermissionResolvable,
	UserContextMenuCommandInteraction,
} from 'discord.js'

export type CommandType = ApplicationCommandType.ChatInput | ApplicationCommandType.Message | ApplicationCommandType.User
export type CommandContexts = readonly InteractionContextType[]

type CacheMode<Contexts extends CommandContexts> = Contexts[number] extends InteractionContextType.Guild ? 'cached' : CacheType

type RunInteraction<Type, Contexts extends CommandContexts> = Type extends ApplicationCommandType.Message
	? MessageContextMenuCommandInteraction<CacheMode<Contexts>>
	: Type extends ApplicationCommandType.User
		? UserContextMenuCommandInteraction<CacheMode<Contexts>>
		: ChatInputCommandInteraction<CacheMode<Contexts>>

/** Taken from a method so that a handler for cached guilds still fits a list of any command. */
type AutocompleteRun<Contexts extends CommandContexts, Value> = {
	run(interaction: AutocompleteInteraction<CacheMode<Contexts>>): Promise<readonly ApplicationCommandOptionChoiceData<Value extends string | number ? Value : never>[] | undefined | void>
}['run']

interface BaseOption {
	name: string
	nameLocalizations?: LocalizationMap
	description?: string
	descriptionLocalizations?: LocalizationMap
}

interface StringOption<Contexts extends CommandContexts> extends BaseOption {
	type: ApplicationCommandOptionType.String
	required?: boolean
	choices?: readonly ApplicationCommandOptionChoiceData<string>[]
	minLength?: number
	maxLength?: number
	autocomplete?: true | AutocompleteRun<Contexts, string>
}

interface NumberOption<Contexts extends CommandContexts> extends BaseOption {
	type: ApplicationCommandOptionType.Number | ApplicationCommandOptionType.Integer
	required?: boolean
	choices?: readonly ApplicationCommandOptionChoiceData<number>[]
	minValue?: number
	maxValue?: number
	autocomplete?: true | AutocompleteRun<Contexts, number>
}

interface ChannelOption extends BaseOption {
	type: ApplicationCommandOptionType.Channel
	required?: boolean
	channelTypes?: readonly ApplicationCommandOptionAllowedChannelTypes[]
}

interface PlainOption extends BaseOption {
	type:
		| ApplicationCommandOptionType.Attachment
		| ApplicationCommandOptionType.Boolean
		| ApplicationCommandOptionType.Mentionable
		| ApplicationCommandOptionType.Role
		| ApplicationCommandOptionType.User
	required?: boolean
}

export type ValueOption<Contexts extends CommandContexts = CommandContexts> =
	| StringOption<Contexts>
	| NumberOption<Contexts>
	| ChannelOption
	| PlainOption

export interface SubcommandOption<Contexts extends CommandContexts = CommandContexts> extends BaseOption {
	type: ApplicationCommandOptionType.Subcommand
	options?: ValueOption<Contexts>[]
	/** Checked by the bot before `run`. */
	permissions?: PermissionResolvable
	/** Without it, the subcommand is answered by the `run` of the command. */
	run?(interaction: ChatInputCommandInteraction<CacheMode<Contexts>>): Promise<void>
}

export interface GroupOption<Contexts extends CommandContexts = CommandContexts> extends BaseOption {
	type: ApplicationCommandOptionType.SubcommandGroup
	options: SubcommandOption<Contexts>[]
}

export interface CommandData<
	Type extends CommandType = CommandType,
	Contexts extends CommandContexts = CommandContexts,
> extends Omit<BaseApplicationCommandData, 'contexts'>, BaseOption {
	name: string
	nameLocalizations?: LocalizationMap
	/** `ChatInput` when absent. */
	type?: Type
	/** Only `Guild` when absent. */
	contexts?: Contexts
	options?: ValueOption<Contexts>[] | (SubcommandOption<Contexts> | GroupOption<Contexts>)[]
	run?(interaction: RunInteraction<Type, Contexts>): Promise<void>
	autocomplete?: AutocompleteRun<Contexts, string | number>
}
