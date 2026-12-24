import { PluginRelease } from '../../src/database/entity/PluginRelease'
import { minePluginsOutput } from '../../src/schemas/plugin'
import { sortReleases } from '../../src/services/registry'
import { userProcedure } from '../../src/trpc'

/** The plugins that the user sent, with all their versions. */
export const mine = userProcedure.output(minePluginsOutput).query(async ({ ctx }) => {
	const releases = await PluginRelease.find({
		where: { plugin: { userId: ctx.user.id } },
		relations: { plugin: true },
		select: { id: true, version: true, status: true, reason: true, createdAt: true, plugin: { id: true, key: true, price: true } },
		order: { plugin: { key: 'ASC' } },
	})
	return Array.from(Map.groupBy(releases, ({ plugin }) => plugin.key), ([key, versions]) => ({ key, price: versions[0]!.plugin.price, releases: sortReleases(versions) }))
})
