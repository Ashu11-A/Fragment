import { UserError, type CommandData, type RegisteredComponent, type SubcommandOption } from '@fragment/plugin-sdk'
import type { ComponentType } from '@fragment/protocol/manifest'
import {
	ApplicationCommandOptionType,
	ApplicationCommandType,
	ComponentType as DiscordComponent,
	MessageFlags,
	type AutocompleteInteraction,
	type ChatInputCommandInteraction,
	type CommandInteraction,
	type Interaction,
	type MessageComponentInteraction,
	type MessageContextMenuCommandInteraction,
	type ModalSubmitInteraction,
	type PermissionResolvable,
	type UserContextMenuCommandInteraction,
} from 'discord.js'
import type { Scope } from './scope'

type RunnableCommand = ChatInputCommandInteraction | UserContextMenuCommandInteraction | MessageContextMenuCommandInteraction
type Answerable = CommandInteraction | MessageComponentInteraction | ModalSubmitInteraction

const MAX_CHOICES = 25

const messageTypes: Record<MessageComponentInteraction['componentType'], ComponentType> = {
	[DiscordComponent.Button]: 'button',
	[DiscordComponent.StringSelect]: 'select.string',
	[DiscordComponent.UserSelect]: 'select.user',
	[DiscordComponent.RoleSelect]: 'select.role',
	[DiscordComponent.ChannelSelect]: 'select.channel',
	[DiscordComponent.MentionableSelect]: 'select.mentionable',
}

/** Delivers each interaction to the plugin that registered it. One without an owner, such as those of collectors, is ignored. */
export class Router {
	constructor(private readonly scopes: ReadonlyMap<string, Scope>) {}

	async route(interaction: Interaction) {
		if (interaction.isAutocomplete()) await this.complete(interaction)
		else if (interaction.isChatInputCommand() || interaction.isContextMenuCommand()) await this.runCommand(interaction)
		else if (interaction.isMessageComponent() || interaction.isModalSubmit()) await this.runComponent(interaction)
	}

	private async complete(interaction: AutocompleteInteraction) {
		const found = this.findCommand(interaction)
		if (!found) return
		const { scope, command } = found
		const subcommand = findSubcommand(command, interaction)
		await scope.guard(async () => {
			requirePermissions(interaction, subcommand?.permissions)
			const focused = interaction.options.getFocused(true).name
			const option = (subcommand ?? command).options?.find(({ name }) => name === focused)
			const own = option && 'autocomplete' in option ? option.autocomplete : undefined
			const choices = await (typeof own === 'function' ? own(interaction) : command.autocomplete?.(interaction))
			if (choices) await interaction.respond(choices.slice(0, MAX_CHOICES))
		}, () => interaction.respond([]))
	}

	private async runCommand(interaction: RunnableCommand) {
		const found = this.findCommand(interaction)
		if (!found) return
		const { scope, command } = found
		await scope.guard(async () => {
			if (interaction.isChatInputCommand()) {
				const subcommand = findSubcommand(command, interaction)
				requirePermissions(interaction, subcommand?.permissions)
				if (subcommand?.run) return subcommand.run(interaction)
			}
			await command.run?.(interaction)
		}, message => answer(interaction, message))
	}

	private async runComponent(interaction: MessageComponentInteraction | ModalSubmitInteraction) {
		const found = typesOf(interaction).map(type => this.findComponent(type, interaction.customId)).find(item => item !== undefined)
		if (!found || !isReachable(found.component, interaction)) return
		const { scope, component, params } = found
		await scope.guard(async () => {
			requirePermissions(interaction, component.permissions)
			await component.run(interaction, params)
		}, message => answer(interaction, message))
	}

	private findCommand({ commandName, commandType }: { commandName: string, commandType: ApplicationCommandType }) {
		for (const scope of this.scopes.values()) {
			const command = scope.registration.commands.find(({ name, type = ApplicationCommandType.ChatInput }) => name === commandName && type === commandType)
			if (command) return { scope, command }
		}
	}

	/** Between ids that match, the one with fewer parameters wins: `/ticket/Open/new` before `/ticket/Open/:id`. */
	private findComponent(type: ComponentType, customId: string) {
		let best: { scope: Scope, component: RegisteredComponent, params: Record<string, string>, size: number } | undefined
		for (const scope of this.scopes.values()) {
			for (const component of scope.registration.components) {
				const params = component.type === type && matchId(component.id, customId)
				if (!params) continue
				const size = Object.keys(params).length
				if (!best || size < best.size) best = { scope, component, params, size }
			}
		}
		return best
	}
}

function typesOf(interaction: MessageComponentInteraction | ModalSubmitInteraction): ComponentType[] {
	if (!interaction.isModalSubmit()) return [messageTypes[interaction.componentType]]
	return interaction.isFromMessage() ? ['modal.component', 'modal'] : ['modal']
}

function matchId(id: string, customId: string) {
	const names = id.split('/')
	const values = customId.split('/')
	if (names.length !== values.length) return
	const params: Record<string, string> = {}
	for (const [index, name] of names.entries()) {
		const value = values[index]!
		if (name.startsWith(':')) params[name.slice(1)] = value
		else if (name !== value) return
	}
	return params
}

function isReachable({ cache }: RegisteredComponent, interaction: MessageComponentInteraction | ModalSubmitInteraction) {
	if (cache === 'cached') return interaction.inCachedGuild()
	return cache !== 'raw' || interaction.inRawGuild()
}

function findSubcommand(command: CommandData, { options }: ChatInputCommandInteraction | AutocompleteInteraction): SubcommandOption | undefined {
	const groupName = options.getSubcommandGroup(false)
	const name = options.getSubcommand(false)
	for (const option of command.options ?? []) {
		if (option.type === ApplicationCommandOptionType.SubcommandGroup && option.name === groupName) return option.options.find(item => item.name === name)
		if (option.type === ApplicationCommandOptionType.Subcommand && !groupName && option.name === name) return option
	}
}

function requirePermissions({ memberPermissions }: Pick<Interaction, 'memberPermissions'>, permissions?: PermissionResolvable) {
	if (permissions === undefined || memberPermissions?.has(permissions)) return
	throw new UserError('Você não tem permissão para usar isto.')
}

/** After `deferUpdate`, editing the reply would replace the message of the component, so this sends another one. */
async function answer(interaction: Answerable, content: string) {
	const reply = { content, flags: MessageFlags.Ephemeral } as const
	if (interaction.replied || interaction.deferred) await interaction.followUp(reply)
	else await interaction.reply(reply)
}
