import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { inspect } from '@fragment/plugin-sdk'
import { bundle } from './bundle'

/** Writes `dist/<key>.js` and `dist/manifest.json`. On error, `dist/` does not exist. */
export async function build(folder: string) {
	const dist = join(folder, 'dist')
	await rm(dist, { recursive: true, force: true })
	try {
		const file = await bundle(folder, dist)
		const { default: plugin } = await import(file)
		const manifest = await inspect(plugin)
		await Bun.write(join(dist, 'manifest.json'), `${JSON.stringify(manifest, null, '\t')}\n`)
		return { file, manifest }
	} catch (error) {
		await rm(dist, { recursive: true, force: true })
		throw error
	}
}
