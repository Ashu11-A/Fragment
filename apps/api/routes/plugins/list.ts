import { Raw } from 'typeorm'
import { PluginRelease } from '../../src/database/entity/PluginRelease'
import { pluginsInput, pluginsOutput } from '../../src/schemas/plugin'
import { sortReleases } from '../../src/services/registry'
import { userProcedure } from '../../src/trpc'

/** The store: each plugin in its newest published version. */
export const list = userProcedure.input(pluginsInput).output(pluginsOutput).query(async ({ input: { search } }) => {
	const releases = await PluginRelease.find({
		where: { status: 'approved', plugin: { key: Raw(column => `LOCATE(:search, ${column})`, { search }) } },
		relations: { plugin: { user: true } },
		select: { id: true, version: true, createdAt: true, plugin: { id: true, key: true, price: true, user: { id: true, name: true } } },
		order: { plugin: { key: 'ASC' } },
	})
	return Array.from(Map.groupBy(releases, ({ plugin }) => plugin.key).values(), versions => {
		const { plugin, version, createdAt } = sortReleases(versions)[0]!
		return { key: plugin.key, creator: plugin.user.name, version, createdAt, price: plugin.price }
	})
})
