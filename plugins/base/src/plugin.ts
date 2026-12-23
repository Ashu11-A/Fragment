import { definePlugin } from '@fragment/plugin-sdk'
import { ping } from './commands/ping'
import { Guild } from './database/entity/Guild'
import { guildLeave } from './events/guild'

export default definePlugin({
	sdk: '^2.0.0',
	entities: { guilds: Guild },
	setup(ctx) {
		ctx.command(ping)
		ctx.event(guildLeave)
		// Unlike `guildCreate`, this also covers the servers the bot was in before the plugin.
		ctx.onGuild(async ({ id }) => {
			await Guild.create({ guildId: id }).save()
		})
	},
})
