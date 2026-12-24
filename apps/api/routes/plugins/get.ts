import { TRPCError } from '@trpc/server'
import { PluginRelease } from '../../src/database/entity/PluginRelease'
import { pluginInput, pluginOutput } from '../../src/schemas/plugin'
import { sortReleases } from '../../src/services/registry'
import { userProcedure } from '../../src/trpc'

export const get = userProcedure.input(pluginInput).output(pluginOutput).query(async ({ input: { key } }) => {
	const releases = await PluginRelease.find({ where: { status: 'approved', plugin: { key } }, relations: { plugin: { user: true } } })
	const [newest] = sortReleases(releases)
	if (!newest) throw new TRPCError({ code: 'NOT_FOUND', message: 'Plugin não encontrado.' })
	const { plugin, version, createdAt, manifest } = newest
	return { key: plugin.key, creator: plugin.user.name, version, createdAt, manifest }
})
