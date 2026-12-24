import type { PluginContext } from '@fragment/plugin-sdk'
import { SqliteDriver } from '@fragment/plugin-sdk/sqlite'
import { expect, mock, test } from 'bun:test'
import type { Guild as DiscordGuild } from 'discord.js'
import { DataSource } from 'typeorm'
import { Claim } from '../src/database/entity/Claim'
import { Config } from '../src/database/entity/Config'
import { Guild } from '../src/database/entity/Guild'
import { Template } from '../src/database/entity/Template'
import { Ticket } from '../src/database/entity/Ticket'
import { TicketMessage } from '../src/database/entity/TicketMessage'
import { TeamChannels } from '../src/services/Channel'
import { TicketService } from '../src/services/Ticket'
import { TranscriptService } from '../src/services/Transcript'

test('keeps the channel and the rows of the ticket when sending the transcript fails', async () => {
	await new DataSource({
		type: 'better-sqlite3',
		driver: SqliteDriver,
		database: ':memory:',
		entities: [Claim, Config, Guild, Template, Ticket, TicketMessage],
		synchronize: true,
	}).initialize()
	const configs = await Config.save({ logsId: 'logs' })
	const row = await Guild.save({ guildId: 'server', configs })
	const claim = await Claim.save({ channelId: 'claims', messageId: 'claim' })
	const ticket = await Ticket.save({ guild: row, claim, ownerId: 'owner', channelId: 'ticket', messageId: 'main', category: { emoji: '🎫', title: 'Tickets' } })
	await TicketMessage.insert({ ticket, messageId: 'message', authorId: 'owner', authorName: 'owner', role: 'member', content: 'Help' })

	const deleteChannel = mock(async () => {})
	const guild = {
		id: 'server',
		name: 'Server',
		iconURL: () => null,
		channels: {
			cache: new Map<string, unknown>([
				['logs', { id: 'logs', send: () => Promise.reject(new Error('send failed')) }],
				['ticket', { id: 'ticket', delete: deleteChannel }],
			]),
		},
	} as unknown as DiscordGuild
	const ctx = { t: (key: string) => key } as PluginContext
	const tickets = new TicketService(ctx, new TranscriptService(ctx, new TeamChannels()))

	await expect(tickets.archive(ticket, guild)).rejects.toThrow('send failed')
	expect(deleteChannel).not.toHaveBeenCalled()
	expect(await Ticket.findOneBy({ id: ticket.id })).toMatchObject({ transcriptSent: false })
	expect(await TicketMessage.count()).toBe(1)
	expect(await Claim.count()).toBe(1)
})
