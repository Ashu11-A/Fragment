import { open, rename, rm } from 'node:fs/promises'
import type { DataSource, DataSourceOptions } from 'typeorm'
import { databaseFile, openSource } from './source'

/** Applies the migrations of one plugin at a time. No other connection to the database may be open meanwhile. */
export class Migrator {
	private readonly file: string

	constructor(private readonly folder: string) {
		this.file = databaseFile(folder)
	}

	/** On error, the database returns to its content before this call. The copy of the last update stays in `bot.db.<key>.bak`. */
	async migrate(key: string, entities: DataSourceOptions['entities'], migrations: DataSourceOptions['migrations']) {
		const history = `${key}_migrations`
		const copy = `${this.file}.${key}.bak`
		const source = await openSource(this.folder, { entities, migrations, migrationsTableName: history })
		try {
			if (!await this.hasPending(source, history)) return
			await this.backup(source, copy)
		} catch (error) {
			await source.destroy()
			throw error
		}
		try {
			// One transaction for all: TypeORM turns foreign keys off before it, and SQLite ignores that pragma inside one.
			await source.runMigrations({ transaction: 'all' })
		} catch (error) {
			await source.destroy()
			await this.restore(copy)
			throw error
		}
		await source.destroy()
	}

	/** `showMigrations` of TypeORM would create the history table before the copy. */
	private async hasPending(source: DataSource, history: string) {
		const tables = await source.query('SELECT name FROM sqlite_master WHERE name = ?', [history])
		if (!tables.length) return source.migrations.length > 0
		const applied: { name: string }[] = await source.query(`SELECT name FROM "${history}"`)
		const names = new Set(applied.map(row => row.name))
		return source.migrations.some(migration => !names.has(migration.name ?? migration.constructor.name))
	}

	/** `VACUUM INTO` reads through the connection, so the copy includes what is still in the WAL. */
	private async backup(source: DataSource, copy: string) {
		await rm(copy, { force: true })
		await source.query('VACUUM INTO ?', [copy])
		// SQLite does not sync this file, and restoring puts it in place of the only database.
		const handle = await open(copy, 'r+')
		await handle.sync()
		await handle.close()
	}

	private async restore(copy: string) {
		await rm(`${this.file}-wal`, { force: true })
		await rm(`${this.file}-shm`, { force: true })
		await rename(copy, this.file)
	}
}
