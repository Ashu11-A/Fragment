import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EntitySchema, type MigrationInterface, type QueryRunner } from 'typeorm'
import { Migrator } from '../src/database/migrator'
import { openSource } from '../src/database/source'

class CreateGuilds1700000000000 implements MigrationInterface {
	async up(runner: QueryRunner) {
		await runner.query('CREATE TABLE base_guilds (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, name text NOT NULL)')
		await runner.query("INSERT INTO base_guilds (name) VALUES ('guild')")
	}

	async down() {}
}

class CreateTickets1700000000000 implements MigrationInterface {
	async up(runner: QueryRunner) {
		await runner.query('CREATE TABLE ticket_tickets (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, title text NOT NULL, topic text)')
		await runner.query("INSERT INTO ticket_tickets (title, topic) VALUES ('refund', 'billing')")
	}

	async down() {}
}

class DropTickets1700000000001 implements MigrationInterface {
	async up(runner: QueryRunner) {
		await runner.query('DROP TABLE ticket_tickets')
		// With the change committed, the rollback of TypeORM cannot undo it: only the copy can.
		await runner.commitTransaction()
		throw new Error('broken migration')
	}

	async down() {}
}

// Not decorated: from the repository root, `bun test` ignores the decorator flags of this workspace.
const ticketWithoutTopic = new EntitySchema<{ id: number, title: string }>({
	name: 'ticket_tickets',
	columns: {
		id: { type: Number, primary: true, generated: true },
		title: { type: 'text' },
	},
})

let folder: string

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), 'fragment-database-'))
})

afterEach(() => rm(folder, { recursive: true }))

test('a failed migration restores the database and keeps what another plugin migrated', async () => {
	const migrator = new Migrator(folder)
	await migrator.migrate('ticket', [], [CreateTickets1700000000000])

	await migrator.migrate('base', [], [CreateGuilds1700000000000])
	const update = migrator.migrate('ticket', [], [CreateTickets1700000000000, DropTickets1700000000001])
	await expect(update).rejects.toThrow('broken migration')

	const source = await openSource(folder, {})
	expect(await source.query('SELECT name FROM base_guilds')).toEqual([{ name: 'guild' }])
	expect(await source.query('SELECT name FROM base_migrations')).toEqual([{ name: 'CreateGuilds1700000000000' }])
	expect(await source.query('SELECT title, topic FROM ticket_tickets')).toEqual([{ title: 'refund', topic: 'billing' }])
	expect(await source.query('SELECT name FROM ticket_migrations')).toEqual([{ name: 'CreateTickets1700000000000' }])
	await source.destroy()
})

test('a column removed from an entity without a migration keeps its data', async () => {
	await new Migrator(folder).migrate('ticket', [ticketWithoutTopic], [CreateTickets1700000000000])

	const source = await openSource(folder, { entities: [ticketWithoutTopic] })
	const tickets = source.getRepository(ticketWithoutTopic)
	const ticket = await tickets.findOneByOrFail({ title: 'refund' })
	ticket.title = 'refund approved'
	await tickets.save(ticket)
	expect(await source.query('SELECT title, topic FROM ticket_tickets')).toEqual([{ title: 'refund approved', topic: 'billing' }])
	await source.destroy()
})
