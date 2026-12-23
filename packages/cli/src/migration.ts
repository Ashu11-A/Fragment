import { rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { prefixTables, tableName, type PluginDefinition } from '@fragment/plugin-sdk'
import { SqliteDriver } from '@fragment/plugin-sdk/sqlite'
import { DataSource, getMetadataArgsStorage } from 'typeorm'
import { build } from './build'

/**
 * Writes to `src/database/migration/` what the entities have and the existing migrations do not create.
 * Returns the path of the file, or `undefined` when there is no difference.
 */
export async function generateMigration(folder: string, name: string) {
	if (!/^[A-Za-z][\w-]*$/.test(name)) throw new Error('O nome da migration começa com letra e usa só letras sem acento, números, - e _.')

	const { file, manifest } = await build(folder)
	const { default: plugin }: { default: PluginDefinition } = await import(file)
	const { up, down } = await compareSchema(plugin, manifest.tables)
	if (!up.length) return

	const timestamp = Date.now()
	const className = `${name.replace(/(?:^|[-_]+)(\w)/g, (_, letter: string) => letter.toUpperCase())}${timestamp}`
	const path = join(folder, 'src/database/migration', `${timestamp}-${name}.ts`)
	await Bun.write(path, migrationCode(className, up, down))
	// This build does not have the new migration.
	await rm(dirname(file), { recursive: true })
	return path
}

/** Applies the existing migrations to an empty database and asks TypeORM what is missing. */
async function compareSchema({ key, migrations }: PluginDefinition, tables: string[]) {
	const entities = getMetadataArgsStorage().tables
		.map(table => table.target)
		.filter(target => typeof target === 'function')
		.map(target => target as new () => object)
		.filter(entity => tables.includes(tableName(key, entity)))
	prefixTables(key, entities)

	const source = await new DataSource({
		type: 'better-sqlite3',
		driver: SqliteDriver,
		database: ':memory:',
		entities,
		migrations,
		migrationsTableName: `${key}_migrations`,
	}).initialize()
	try {
		await source.runMigrations({ transaction: 'all' })
		const { upQueries, downQueries } = await source.driver.createSchemaBuilder().log()
		return { up: upQueries, down: downQueries.toReversed() }
	} finally {
		await source.destroy()
	}
}

type Queries = Awaited<ReturnType<typeof compareSchema>>['up']

function migrationCode(className: string, up: Queries, down: Queries) {
	const calls = (queries: Queries) => queries.map(({ query, parameters }) => {
		const values = parameters?.length ? `, ${JSON.stringify(parameters)}` : ''
		return `\t\tawait queryRunner.query(\`${query.replace(/[\\`]|\$\{/g, '\\$&')}\`${values})`
	}).join('\n')
	return `import type { MigrationInterface, QueryRunner } from 'typeorm'

export class ${className} implements MigrationInterface {
	name = '${className}'

	async up(queryRunner: QueryRunner) {
${calls(up)}
	}

	async down(queryRunner: QueryRunner) {
${calls(down)}
	}
}
`
}
