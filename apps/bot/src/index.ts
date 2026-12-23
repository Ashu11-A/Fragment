import { once } from 'node:events'
import { ready } from '@fragment/protocol/bot'
import { Client, Events, Partials } from 'discord.js'
import { readConfig } from './config'
import { Loader } from './host/loader'
import { Link } from './link'
import type { Config } from './types/config'

async function start(config: Config) {
	const client = new Client({
		intents: [],
		// As in 1.x: events of old messages arrive too, and answering a deleted message is not an error.
		partials: [
			Partials.User, Partials.Channel, Partials.GuildMember, Partials.Message, Partials.Reaction,
			Partials.GuildScheduledEvent, Partials.ThreadMember, Partials.SoundboardSound, Partials.Poll, Partials.PollAnswer,
		],
		failIfNotExists: false,
		rest: config.discordApi ? { api: config.discordApi } : {},
	})
	const link = config.api && new Link(config.api)
	const loader = new Loader(client, config, link)
	const stop = async () => {
		await loader.stop()
		await client.destroy()
		process.exit(0)
	}
	process.once('SIGTERM', () => void stop().catch(fail))
	process.once('SIGINT', () => void stop().catch(fail))

	link?.follow(settings => loader.apply(settings)).catch(fail)
	const token = link ? await link.token : config.token
	await loader.load()
	client.options.intents = loader.intents
	client.on(Events.Error, error => console.error('[bot] Erro na conexão com o Discord:', error))

	const connected = once(client, Events.ClientReady)
	await client.login(token)
	await connected
	await loader.start()

	if (link) {
		link.ready(loader.report)
		link.record('info', null, 'O bot se conectou ao Discord.')
	} else {
		console.log(JSON.stringify(ready.parse({ type: 'event', name: 'ready', data: loader.report })))
	}
	if (config.dev) {
		await followBuilds(loader)
		await stop()
	}
}

/** `fragment dev` writes `reload` to stdin after each build. The end of stdin means that it is no longer running. */
async function followBuilds(loader: Loader) {
	for await (const line of console) {
		if (line !== 'reload') continue
		try {
			await loader.reload()
			if (!loader.report.failures.length) console.log('[bot] Plugin recarregado.')
		} catch (error) {
			console.error('[bot] Erro ao recarregar o plugin:', error)
		}
	}
}

function fail(error: unknown) {
	console.error(error instanceof Error ? `[bot] ${error.message}` : error)
	process.exit(1)
}

// Promises that a plugin does not await and collector callbacks fail outside its handlers. They must not stop the other plugins.
function survive(error: unknown) {
	console.error('[bot] Erro fora dos eventos dos plugins:', error)
}

process.on('uncaughtException', survive)
process.on('unhandledRejection', survive)

try {
	await start(readConfig())
} catch (error) {
	fail(error)
}
