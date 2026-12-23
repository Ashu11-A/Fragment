import type { ApplicationCommandType, InteractionContextType } from 'discord.js'
import type { Component } from './component'
import type { CommandContexts, CommandData, CommandType } from './types/command'

export class Command<
	const Type extends CommandType = ApplicationCommandType.ChatInput,
	const Contexts extends CommandContexts = readonly [InteractionContextType.Guild],
> {
	/** Registered together with the command by `ctx.command`. */
	readonly actions: Component[] = []

	constructor(readonly data: CommandData<Type, Contexts>) {}

	/** The name only identifies the action to who reads the code. */
	action(_name: string, action: Component) {
		this.actions.push(action)
		return this
	}
}
