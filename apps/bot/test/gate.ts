import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { Readable } from 'node:stream'
import { parseArgs } from 'node:util'
import { ready, type Ready } from '@fragment/protocol/bot'
import { manifest, type Manifest } from '@fragment/protocol/manifest'
import { $ } from 'bun'
import { FakeDiscord, token } from './discord'

const root = resolve(import.meta.dir, '../../..')
const image = `fragment-bot:gate-${process.pid}`
const container = `fragment-gate-${process.pid}`

/** Copies `base` with another SDK range. */
async function copyBase(folder: string, sdk: string) {
	await cp(join(root, 'plugins/base'), folder, { recursive: true })
	const file = join(folder, 'src/plugin.ts')
	const code = await Bun.file(file).text()
	await Bun.write(file, code.replace(/sdk: '.*'/, () => `sdk: '${sdk}'`))
}

/** Compiles the plugin, copies the result to the folder that the bot loads and returns the manifest. */
async function buildPlugin(folder: string, plugins: string) {
	await $`bun run build`.cwd(folder)
	const built = manifest.parse(await Bun.file(join(folder, 'dist/manifest.json')).json())
	await cp(join(folder, 'dist', `${built.key}.js`), join(plugins, `${built.key}.js`))
	return built
}

/** Messages and databases of customers hold these ids and tables. New ones are allowed. */
async function checkCompatibility({ components, tables }: Manifest) {
	const fixed = await Bun.file(join(root, 'packages/plugin-sdk/test/ticket.json')).json() as { components: Record<string, string[]>, tables: string[] }
	const built = new Set(components.map(({ type, id }) => `${type} ${id}`))
	const missing = [
		...Object.entries(fixed.components).flatMap(([type, ids]) => ids.map(id => `${type} ${id}`)).filter(component => !built.has(component)),
		...fixed.tables.filter(table => !tables.includes(table)),
	]
	if (missing.length) throw new Error(`O plugin tickets compilado perdeu ids ou tabelas: ${missing.join(', ')}`)
}

/** Resolves with the ready report. The container keeps running. */
async function startBot(plugins: string, api: string, signal: AbortSignal) {
	const { stdout } = Bun.spawn([
		'docker', 'run', '--name', container, '--read-only', '--network', 'host',
		'--volume', `${plugins}:/plugins:ro`,
		'--env', `DISCORD_TOKEN=${token}`,
		'--env', `FRAGMENT_DISCORD_API=${api}`,
		image,
	], { stdout: 'pipe', stderr: 'inherit', signal })
	for await (const line of createInterface({ input: Readable.fromWeb(stdout) })) {
		console.log(line)
		if (line.startsWith('{"type":"event","name":"ready"')) return ready.parse(JSON.parse(line)).data
	}
	throw signal.reason ?? new Error('O bot encerrou antes de ficar pronto.')
}

async function checkPing(discord: FakeDiscord, signal: AbortSignal) {
	if (!discord.commands.some(({ name }) => name === 'ping')) throw new Error('O bot não publicou o comando /ping.')
	const id = discord.interact({ kind: 'command', name: 'ping' })
	const { body } = await discord.waitFor(({ path }) => path.startsWith(`/interactions/${id}/`), signal)
	const reply = JSON.stringify(body)
	if (!reply.includes('Pong!')) throw new Error(`Resposta inesperada ao /ping: ${reply}`)
}

function checkPlugins({ plugins, failures }: Ready['data'], expected: Manifest[]) {
	if (failures.length) throw new Error(failures.map(({ plugin, reason }) => `Plugin ${plugin} recusado: ${reason}`).join('\n'))
	const missing = expected.filter(({ key }) => !plugins.some(plugin => plugin.key === key))
	if (missing.length) throw new Error(`O bot não carregou: ${missing.map(({ key }) => key).join(', ')}`)
}

function checkRoutes({ requests }: FakeDiscord) {
	const refused = requests.find(({ path }) => /^\/applications\/\d+\/guilds\//.test(path))
	if (refused) throw new Error(`O bot usou uma rota de comandos de servidor: ${refused.method} ${refused.path}`)
}

const { values: { sdk } } = parseArgs({ options: { sdk: { type: 'string' } } })
const interrupted = new AbortController()
// Without this, Ctrl+C would skip the clean-up.
process.once('SIGINT', () => interrupted.abort(new Error('Interrompido.')))

const discord = new FakeDiscord()
const temporary = await mkdtemp(join(tmpdir(), 'fragment-gate-'))
try {
	const folder = sdk ? join(temporary, 'base') : join(root, 'plugins/base')
	if (sdk) await copyBase(folder, sdk)
	const plugins = join(temporary, 'plugins')
	const base = await buildPlugin(folder, plugins)
	const tickets = await buildPlugin(join(root, 'plugins/tickets'), plugins)
	await checkCompatibility(tickets)
	await $`docker build --tag ${image} --file apps/bot/Dockerfile .`.cwd(root)

	const signal = AbortSignal.any([interrupted.signal, AbortSignal.timeout(60_000)])
	checkPlugins(await startBot(plugins, discord.api, signal), [base, tickets])
	await checkPing(discord, signal)
	checkRoutes(discord)
	console.log('O bot carregou base e tickets na mesma imagem, e o /ping respondeu.')
} catch (error) {
	// An aborted wait carries the reason, the time limit or Ctrl+C, in `cause`.
	const reason = error instanceof Error ? error.cause ?? error : error
	console.error(reason instanceof Error ? reason.message : reason)
	process.exitCode = 1
} finally {
	await $`docker rm --force --volumes ${container}`.nothrow().quiet()
	await $`docker image rm --force ${image}`.nothrow().quiet()
	await discord.stop()
	await rm(temporary, { recursive: true })
}
