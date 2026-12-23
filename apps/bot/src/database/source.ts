import { join } from 'node:path'
import { SqliteDriver } from '@fragment/plugin-sdk/sqlite'
import { DataSource, type DataSourceOptions } from 'typeorm'

type SourceOptions = Pick<DataSourceOptions, 'entities' | 'migrations' | 'migrationsTableName'>

export function databaseFile(folder: string) {
	return join(folder, 'bot.db')
}

/** Opens `<folder>/bot.db`. The last source opened with an entity is the one its Active Record methods use. */
export function openSource(folder: string, options: SourceOptions) {
	return new DataSource({
		...options,
		type: 'better-sqlite3',
		driver: SqliteDriver,
		database: databaseFile(folder),
		enableWAL: true,
		synchronize: false,
	}).initialize()
}
