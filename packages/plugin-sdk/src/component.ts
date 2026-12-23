import type { ComponentType } from '@fragment/protocol/manifest'
import type {
	ButtonInteraction,
	CacheType,
	ChannelSelectMenuInteraction,
	MentionableSelectMenuInteraction,
	ModalMessageModalSubmitInteraction,
	ModalSubmitInteraction,
	RoleSelectMenuInteraction,
	StringSelectMenuInteraction,
	UserSelectMenuInteraction,
} from 'discord.js'
import type { ComponentInteraction, ComponentOptions, ModalOptions, PathParams, SelectOptions } from './types/component'

export const ResponderType = {
	Button: 'button',
	StringSelect: 'select.string',
	UserSelect: 'select.user',
	RoleSelect: 'select.role',
	ChannelSelect: 'select.channel',
	MentionableSelect: 'select.mentionable',
	Modal: 'modal',
	ModalComponent: 'modal.component',
} as const satisfies Record<string, ComponentType>

export abstract class Component<Options extends ComponentOptions = ComponentOptions> {
	abstract readonly type: ComponentType

	constructor(readonly options: Options) {}

	abstract run(interaction: ComponentInteraction, params: unknown): Promise<void>
}

interface ButtonOptions<Path extends string, Cache extends CacheType> extends ComponentOptions<Path, Cache> {
	onClick(interaction: ButtonInteraction<Cache>, params: PathParams<Path>): Promise<void>
}

export class Button<const Path extends string, const Cache extends CacheType = 'cached'> extends Component<ButtonOptions<Path, Cache>> {
	readonly type = ResponderType.Button

	run(interaction: ButtonInteraction<Cache>, params: PathParams<Path>) {
		return this.options.onClick(interaction, params)
	}
}

abstract class Select<Path extends string, Cache extends CacheType, Interaction extends ComponentInteraction> extends Component<SelectOptions<Path, Cache, Interaction>> {
	run(interaction: Interaction, params: PathParams<Path>) {
		return this.options.onSelect(interaction, params)
	}
}

export class StringSelect<const Path extends string, const Cache extends CacheType = 'cached'> extends Select<Path, Cache, StringSelectMenuInteraction<Cache>> {
	readonly type = ResponderType.StringSelect
}

export class UserSelect<const Path extends string, const Cache extends CacheType = 'cached'> extends Select<Path, Cache, UserSelectMenuInteraction<Cache>> {
	readonly type = ResponderType.UserSelect
}

export class RoleSelect<const Path extends string, const Cache extends CacheType = 'cached'> extends Select<Path, Cache, RoleSelectMenuInteraction<Cache>> {
	readonly type = ResponderType.RoleSelect
}

export class ChannelSelect<const Path extends string, const Cache extends CacheType = 'cached'> extends Select<Path, Cache, ChannelSelectMenuInteraction<Cache>> {
	readonly type = ResponderType.ChannelSelect
}

export class MentionableSelect<const Path extends string, const Cache extends CacheType = 'cached'> extends Select<Path, Cache, MentionableSelectMenuInteraction<Cache>> {
	readonly type = ResponderType.MentionableSelect
}

/** Answers forms opened by a command and by a component of a message. */
export class Modal<const Path extends string, const Cache extends CacheType = 'cached'> extends Component<ModalOptions<Path, Cache, ModalSubmitInteraction<Cache>>> {
	readonly type = ResponderType.Modal

	run(interaction: ModalSubmitInteraction<Cache>, params: PathParams<Path>) {
		return this.options.onSubmit(interaction, params)
	}
}

/** Answers only forms opened by a component of a message, before a `Modal` with the same id. */
export class ModalComponent<const Path extends string, const Cache extends CacheType = 'cached'> extends Component<ModalOptions<Path, Cache, ModalMessageModalSubmitInteraction<Cache>>> {
	readonly type = ResponderType.ModalComponent

	run(interaction: ModalMessageModalSubmitInteraction<Cache>, params: PathParams<Path>) {
		return this.options.onSubmit(interaction, params)
	}
}
