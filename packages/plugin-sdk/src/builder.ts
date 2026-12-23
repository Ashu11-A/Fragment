import {
	ActionRowBuilder,
	ButtonStyle,
	ButtonBuilder as DiscordButton,
	ModalBuilder as DiscordModal,
	StringSelectMenuBuilder as DiscordSelect,
	type AnyComponentBuilder,
	type APIMessageComponentEmoji,
} from 'discord.js'
import { componentId } from './plugin'
import type { ButtonComponentData, ModalBuilderData, StringSelectMenuData } from './types/component'

// `key` is set by `bind()` in a subclass for each plugin.

export class ButtonBuilder extends DiscordButton {
	static key?: string
	/** As the plugin wrote it, without the prefix. */
	readonly customId?: string

	constructor({ customId, style, label, disabled = false, emoji, url }: ButtonComponentData) {
		super()
		this.customId = customId
		this.setStyle(style).setDisabled(disabled)
		if (url !== undefined) this.setURL(url)
		else if (customId !== undefined) this.setCustomId(componentId(new.target.key, customId))
		if (label) this.setLabel(label)
		if (emoji) this.setEmoji(emoji)
	}
}

export class ModalBuilder extends DiscordModal {
	static key?: string

	constructor({ components, customId, title }: ModalBuilderData) {
		super()
		this.setTitle(title).setCustomId(componentId(new.target.key, customId))
		if (components) this.setComponents(components)
	}
}

export class StringSelectMenuBuilder extends DiscordSelect {
	static key?: string

	constructor({ customId, options, disabled, maxValues, minValues, placeholder }: StringSelectMenuData) {
		super()
		this.setOptions(options).setCustomId(componentId(new.target.key, customId))
		if (disabled) this.setDisabled(disabled)
		if (maxValues) this.setMaxValues(maxValues)
		if (minValues !== undefined) this.setMinValues(minValues)
		if (placeholder) this.setPlaceholder(placeholder)
	}
}

/** Splits the components into rows of up to `lines` items. */
export function ActionDrawer<T extends AnyComponentBuilder>(components: T[], lines = 5) {
	const rows: ActionRowBuilder<T>[] = []
	for (let start = 0; start < components.length; start += lines) {
		rows.push(new ActionRowBuilder<T>().addComponents(components.slice(start, start + lines)))
	}
	return rows
}

/** A row with one link button to a channel. */
export function buttonRedirect({ guildId, channelId, emoji, label }: {
	guildId: string | null
	channelId?: string
	emoji?: APIMessageComponentEmoji
	label: string
}) {
	const url = `https://discord.com/channels/${guildId}/${channelId}`
	return new ActionRowBuilder<DiscordButton>().addComponents(new DiscordButton({ emoji, label, url, style: ButtonStyle.Link }))
}
