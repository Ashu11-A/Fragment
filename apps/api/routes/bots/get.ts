import { Setting } from '../../src/database/entity/Setting'
import { botOutput } from '../../src/schemas/bot'
import { entitlements } from '../../src/services/entitlements'
import { fleet } from '../../src/services/fleet'
import { registry } from '../../src/services/registry'
import { botProcedure } from '../../src/trpc'

export const get = botProcedure.output(botOutput).query(async ({ ctx: { bot } }) => {
	const settings = await Setting.find({ where: { botId: bot.id }, order: { plugin: 'ASC', name: 'ASC' } })
	return {
		...bot,
		online: fleet.isBotOnline(bot.id),
		memory: await entitlements.memoryOf(bot.userId),
		variables: settings.map(setting => ({ ...setting, value: setting.secret ? null : setting.value })),
		plugins: await registry.installed(bot.id),
	}
})
