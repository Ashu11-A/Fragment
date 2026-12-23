import { watch } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { userInfo } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { parseEnv } from 'node:util'
import { bundle } from './bundle'

const root = resolve(import.meta.dir, '../../..')
const botFile = 'apps/bot/src/index.ts'

/** Runs the bot with the plugin in `folder` until Ctrl+C and returns the exit code. */
export async function dev(folder: string, image?: string) {
	if (!image && relative(root, folder).startsWith('..')) {
		console.error('Fora do repositório do Fragment, informe a imagem do bot: fragment dev --image <imagem>')
		return 1
	}

	// Not in `dist/`, which `fragment build` deletes. Inside the plugin, so that its imports find the packages.
	const cache = join(folder, 'node_modules/.cache/fragment')
	const plugins = join(cache, 'plugins')
	const data = join(cache, 'data')
	await rm(plugins, { recursive: true, force: true })
	await mkdir(data, { recursive: true })
	await bundle(folder, plugins)

	const bot = Bun.spawn(image
		? [...await dockerCommand(folder, plugins, data, image), ...botCommand('/', '/plugins', '/data')]
		: botCommand(root, plugins, data), {
		stdin: 'pipe',
		stdout: 'inherit',
		stderr: 'inherit',
		// In the group of the terminal, the bot would receive Ctrl+C twice and end without closing the plugins.
		detached: true,
	})
	for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => bot.kill('SIGTERM'))

	const rebuild = async () => {
		try {
			await bundle(folder, plugins)
			bot.stdin.write('reload\n')
			await bot.stdin.flush()
		} catch (error) {
			console.error('A compilação falhou. O bot continua com a versão anterior.')
			console.error(error)
		}
	}
	let builds = Promise.resolve()
	let timer: Timer | undefined
	// Saving one file emits several events.
	watch(join(folder, 'src'), { recursive: true }, () => {
		clearTimeout(timer)
		timer = setTimeout(() => {
			builds = builds.then(rebuild)
		}, 100)
	})
	return bot.exited
}

function botCommand(base: string, plugins: string, data: string) {
	return ['bun', join(base, botFile), '--dev', '--plugins', plugins, '--data', data]
}

async function dockerCommand(folder: string, plugins: string, data: string, image: string) {
	// Bun already read these files, so Docker needs only the names and takes the values from the environment.
	const names = new Set(['DISCORD_TOKEN', 'FRAGMENT_LANGUAGE', 'FRAGMENT_DISCORD_API'])
	for await (const file of new Bun.Glob('.env*').scan({ cwd: folder, dot: true })) {
		for (const name of Object.keys(parseEnv(await Bun.file(join(folder, file)).text()))) names.add(name)
	}
	const { uid, gid } = userInfo()
	return [
		'docker', 'run', '--rm', '--init', '--interactive', '--read-only',
		'--user', `${uid}:${gid}`,
		'--volume', `${plugins}:/plugins:ro`,
		'--volume', `${data}:/data`,
		...Array.from(names, name => ['--env', name]).flat(),
		image,
	]
}
