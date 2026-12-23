import { Event } from '@fragment/plugin-sdk'
import { Guild } from '../database/entity/Guild'

export const guildLeave = new Event({
	name: 'guildLeave',
	event: 'guildDelete',
	async run({ id }) {
		await Guild.delete({ guildId: id })
	},
})
