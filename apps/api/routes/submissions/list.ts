import { PluginRelease } from '../../src/database/entity/PluginRelease'
import { submissionsOutput } from '../../src/schemas/plugin'
import { adminProcedure } from '../../src/trpc'

/** What waits for the review, the oldest first. */
export const list = adminProcedure.output(submissionsOutput).query(async () => {
	const releases = await PluginRelease.find({ where: { status: 'pending' }, relations: { plugin: { user: true }, file: true }, order: { id: 'ASC' } })
	return releases.map(({ plugin, file, ...release }) => ({ ...release, plugin: plugin.key, creator: plugin.user.name, size: file.size }))
})
