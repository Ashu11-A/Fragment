import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { Readable } from 'node:stream'
import { parseArgs } from 'node:util'
import { ready } from '@fragment/protocol/bot'
import { $ } from 'bun'
import { FakeDiscord, token } from './discord'

const root = resolve(import.meta.dir, '../../..')
const image = `fragment-bot:gate-${process.pid}`
const container = `fragment-gate-${process.pid}`

/** Compiles a copy of `base` that declares another SDK range. */
async function buildCopy(folder: string, sdk: string) {
	await cp(join(root, 'plugins/base'), folder, { recursive: true })
	const file = join(folder, 'src/plugin.ts')
	const code = await Bun.file(file).text()
	await Bun.write(file, code.replace(/sdk: '.*'/, () => `sdk: '${sdk}'`))
	await buildPlugin(folder)
}

async function buildPlugin(folder: string) {
	await $`bun run build`.cwd(folder)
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
	const plugin = sdk ? join(temporary, 'base') : join(root, 'plugins/base')
	await (sdk ? buildCopy(plugin, sdk) : buildPlugin(plugin))
	await $`docker build --tag ${image} --file apps/bot/Dockerfile .`.cwd(root)

	const signal = AbortSignal.any([interrupted.signal, AbortSignal.timeout(60_000)])
	const { failures } = await startBot(join(plugin, 'dist'), discord.api, signal)
	if (failures.length) throw new Error(failures.map(({ plugin, reason }) => `Plugin ${plugin} recusado: ${reason}`).join('\n'))
	await checkPing(discord, signal)
	checkRoutes(discord)
	console.log('O plugin base respondeu ao /ping dentro da imagem do bot.')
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
