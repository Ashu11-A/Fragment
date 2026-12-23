import type { ColorResolvable, CommandInteraction, Message, MessageComponentInteraction, ModalSubmitInteraction } from 'discord.js'

export type AnyInteraction = CommandInteraction | MessageComponentInteraction | ModalSubmitInteraction

export interface DiscordErrorOptions {
	interaction: AnyInteraction | Message
	/** `true` when absent. */
	ephemeral?: boolean
	element: string
	color?: ColorResolvable
}

export type NotFoundType = 'Database' | 'Channel' | 'Message'
