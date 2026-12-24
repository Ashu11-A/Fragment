import { TRPCError } from '@trpc/server'
import { dataSource } from '../../src/database/datasource'
import { PluginRelease } from '../../src/database/entity/PluginRelease'
import { pluginInput, pluginOutput } from '../../src/schemas/plugin'
import { billing } from '../../src/services/billing'
import { entitlements } from '../../src/services/entitlements'
import { sortReleases } from '../../src/services/registry'
import { userProcedure } from '../../src/trpc'

export const get = userProcedure.input(pluginInput).output(pluginOutput).query(async ({ ctx, input: { key } }) => {
	const releases = await PluginRelease.find({ where: { status: 'approved', plugin: { key } }, relations: { plugin: { user: true } } })
	const [newest] = sortReleases(releases)
	if (!newest) throw new TRPCError({ code: 'NOT_FOUND', message: 'Plugin não encontrado.' })
	const { plugin, version, createdAt, manifest } = newest
	return {
		key: plugin.key,
		creator: plugin.user.name,
		version,
		createdAt,
		manifest,
		price: plugin.price,
		services: await billing.sellingServices(plugin),
		owned: await entitlements.ownsPlugin(dataSource.manager, ctx.user.id, plugin),
	}
})
