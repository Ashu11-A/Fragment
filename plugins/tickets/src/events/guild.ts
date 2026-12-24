import type { Guild as DiscordGuild } from 'discord.js'
import { Config } from '../database/entity/Config'
import { Guild } from '../database/entity/Guild'

/**
 * Creates the rows of a server that does not have them yet.
 * Several servers run this at the same time on one connection, so it avoids `save()`, which opens a transaction.
 */
export async function setupGuild({ id: guildId }: DiscordGuild) {
	if (await Guild.existsBy({ guildId })) return
	const { identifiers: [config] } = await Config.insert({})
	await Guild.insert({ guildId, configs: config })
}
