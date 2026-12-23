import { isDeepStrictEqual } from 'node:util'
import type { CommandData, GroupOption, SubcommandOption, ValueOption } from '@fragment/plugin-sdk'
import {
	ApplicationCommandOptionType,
	ApplicationCommandType,
	ApplicationIntegrationType,
	DiscordAPIError,
	InteractionContextType,
	PermissionsBitField,
	Routes,
	type APIApplicationCommand,
	type ApplicationCommandOptionChoiceData,
	type Client,
} from 'discord.js'
import type { RefusedPlugin } from '../types/plugin'
import type { Scope } from './scope'

/** Leaves in Discord only the commands of the loaded plugins, and writes only what changed. */
export class Publisher {
	constructor(private readonly client: Client<true>) {}

	async publish(scopes: Iterable<Scope>) {
		const route = Routes.applicationCommands(this.client.application.id)
		const query = new URLSearchParams({ with_localizations: 'true' })
		const stale = new Set(await this.client.rest.get(route, { query }) as APIApplicationCommand[])
		const refused: RefusedPlugin[] = []
		for (const { plugin, registration } of scopes) {
			for (const command of registration.commands) {
				const body = toBody(command)
				const published = stale.values().find(({ name, type }) => name === body.name && type === body.type)
				if (published) stale.delete(published)
				if (published && isPublished(body, published)) continue
				try {
					await this.client.rest.post(route, { body })
				} catch (error) {
					if (!(error instanceof DiscordAPIError) || error.status !== 400) throw error
					refused.push({ key: plugin.key, error: new Error(`O Discord recusou o comando "${command.name}": ${error.message}`) })
				}
			}
		}
		for (const { id, type } of stale) {
			// Discord creates this one for applications with an activity.
			if (type === ApplicationCommandType.PrimaryEntryPoint) continue
			await this.client.rest.delete(Routes.applicationCommand(this.client.application.id, id))
		}
		return refused
	}
}

function toBody(command: CommandData) {
	const { name, type = ApplicationCommandType.ChatInput, description = name, defaultMemberPermissions } = command
	return {
		name,
		type,
		name_localizations: command.nameLocalizations,
		...type === ApplicationCommandType.ChatInput && {
			description,
			description_localizations: command.descriptionLocalizations,
			options: command.options?.map(toOption),
		},
		default_member_permissions: defaultMemberPermissions == null ? null : PermissionsBitField.resolve(defaultMemberPermissions).toString(),
		nsfw: command.nsfw,
		contexts: command.contexts ?? [InteractionContextType.Guild],
		integration_types: command.integrationTypes ?? [ApplicationIntegrationType.GuildInstall],
	}
}

function toOption(option: ValueOption | SubcommandOption | GroupOption): object {
	const { name, type, description = name } = option
	const base = { name, type, description, name_localizations: option.nameLocalizations, description_localizations: option.descriptionLocalizations }
	switch (option.type) {
		case ApplicationCommandOptionType.Subcommand:
		case ApplicationCommandOptionType.SubcommandGroup:
			return { ...base, options: option.options?.map(toOption) }
		case ApplicationCommandOptionType.String:
			return { ...base, ...toChoices(option), required: option.required, min_length: option.minLength, max_length: option.maxLength }
		case ApplicationCommandOptionType.Integer:
		case ApplicationCommandOptionType.Number:
			return { ...base, ...toChoices(option), required: option.required, min_value: option.minValue, max_value: option.maxValue }
		case ApplicationCommandOptionType.Channel:
			return { ...base, required: option.required, channel_types: option.channelTypes }
		default:
			return { ...base, required: option.required }
	}
}

/** Discord refuses an option with both. */
function toChoices({ autocomplete, choices }: { autocomplete?: unknown, choices?: readonly ApplicationCommandOptionChoiceData[] }) {
	if (autocomplete) return { autocomplete: true }
	return { choices: choices?.map(({ name, value, nameLocalizations }) => ({ name, value, name_localizations: nameLocalizations })) }
}

function isPublished(body: object, published: APIApplicationCommand) {
	const current = Object.fromEntries(Object.entries(published).filter(([name]) => name in body))
	return isDeepStrictEqual(compact(body), compact(current))
}

/** Without the fields that mean the same as an absent one, which Discord may omit or fill in. */
function compact(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(compact)
	if (typeof value !== 'object' || value === null) return value
	return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, compact(item)]).filter(([, item]) => !isEmpty(item)))
}

function isEmpty(value: unknown) {
	return value === undefined || value === null || value === false || (typeof value === 'object' && Object.keys(value).length === 0)
}
