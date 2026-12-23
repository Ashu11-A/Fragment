import { join } from 'node:path'
import * as sdk from '@fragment/plugin-sdk'
import type { BunPlugin } from 'bun'
import type { PluginPackage } from './types/plugin'

const SDK = '@fragment/plugin-sdk'
const ENTRY = 'fragment:entry'
const BOUND_SDK = 'fragment:sdk'

/** The bot provides these, so that `instanceof` and the TypeORM metadata work across plugins. */
export const externals = ['discord.js', 'typeorm', 'reflect-metadata', SDK]

/** Compiles the plugin in `folder` to `<outdir>/<key>.js` and returns the path of that file. */
export async function bundle(folder: string, outdir: string) {
	const { name, version, module }: Partial<PluginPackage> = await Bun.file(join(folder, 'package.json')).json()
	if (!name || !version || !module) throw new Error('O package.json do plugin precisa de name, version e module.')

	const file = join(outdir, `${sdk.pluginKey(name)}.js`)
	await Bun.build({
		entrypoints: [ENTRY],
		root: folder,
		outdir,
		naming: `${sdk.pluginKey(name)}.js`,
		target: 'bun',
		external: externals,
		plugins: [
			virtualModules({
				[ENTRY]: await entryCode(folder, module),
				[BOUND_SDK]: boundSdkCode(name, version),
			}),
			entityNames(join(folder, 'src/')),
		],
	})
	return file
}

function virtualModules(modules: Record<string, string>): BunPlugin {
	return {
		name: 'fragment',
		setup(build) {
			build.onResolve({ filter: /^fragment:/ }, ({ path }) => ({ path, namespace: 'fragment' }))
			build.onResolve({ filter: new RegExp(`^${SDK}$`) }, ({ importer }) => importer === BOUND_SDK
				? { path: SDK, external: true }
				: { path: BOUND_SDK, namespace: 'fragment' })
			build.onLoad({ filter: /.*/, namespace: 'fragment' }, ({ path }) => ({ contents: modules[path] ?? '', loader: 'js' }))
		},
	}
}

/**
 * An `@Entity()` without a name takes the table name from the class, and Bun renames classes with equal names
 * in different files (`Config2`). This gives each entity its written name back, only in the bundle.
 */
function entityNames(source: string): BunPlugin {
	return {
		name: 'fragment-entity-names',
		setup(build) {
			build.onLoad({ filter: /\.[jt]s$/ }, async ({ path }) => {
				if (!path.startsWith(source)) return
				const code = await Bun.file(path).text()
				const names = Array.from(code.matchAll(/@Entity\([^]*?\bclass\s+(\w+)/g), match => match[1])
				const restore = names.map(name => `Object.defineProperty(${name}, 'name', { value: '${name}' })`)
				return { contents: [code, ...restore].join('\n'), loader: 'ts' }
			})
		},
	}
}

/** Names one by one, because Bun 1.4.0 generates broken code for `export *` from an external. */
function boundSdkCode(name: string, version: string) {
	const bound = Object.keys(sdk.bind())
	const shared = Object.keys(sdk).filter(item => !bound.includes(item))
	return `
		import { bind } from '${SDK}'
		export { ${shared.join(', ')} } from '${SDK}'
		export const { ${bound.join(', ')} } = bind(${JSON.stringify({ name, version })})
	`
}

/** The plugin plus the files of its folders, registered after its own `setup`. */
async function entryCode(folder: string, module: string) {
	const imports: string[] = []
	const load = async (directory: string, binding: string) => {
		const files = await Array.fromAsync(new Bun.Glob(`src/${directory}/**/*.{ts,js}`).scan(folder))
		return files.filter(file => !/Actions\.(ts|js)$/.test(file)).sort().map(file => {
			const item = `item${imports.length}`
			imports.push(`import ${binding}${item} from ${JSON.stringify(join(folder, file))}`)
			return item
		})
	}
	const commands = await load('discord/commands', '')
	const components = await load('discord/components', '')
	const events = await load('discord/events', '')
	const crons = await load('discord/crons', '')
	const migrations = await load('database/migration', '* as ')
	return `
		import plugin from ${JSON.stringify(join(folder, module))}
		${imports.join('\n')}
		const { setup } = plugin
		plugin.setup = async ctx => {
			await setup(ctx)
			${commands.map(item => `ctx.command(${item})`).join('\n')}
			${components.map(item => `ctx.component(${item})`).join('\n')}
			${events.map(item => `ctx.event(${item})`).join('\n')}
			// A 1.x cron file exports a function that receives the ctx.
			for (const cron of [${crons.join(', ')}]) {
				if (typeof cron === 'function') await cron(ctx)
				else ctx.cron(cron)
			}
		}
		// The author may also have listed a migration of the folder in \`migrations\`.
		plugin.migrations = [...new Set([plugin.migrations, ${migrations.map(item => `Object.values(${item})`).join(', ')}].flat())]
		export default plugin
	`
}
