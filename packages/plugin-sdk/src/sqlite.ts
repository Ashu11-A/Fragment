import { Database, type SQLQueryBindings } from 'bun:sqlite'

/**
 * `bun:sqlite` with the interface TypeORM expects from `better-sqlite3`: `{ type: 'better-sqlite3', driver: SqliteDriver }`.
 *
 * No statement outlives its call: TypeORM caches what `prepare` returns, and an open statement
 * would keep the file and its WAL in use after `close`.
 */
export class SqliteDriver {
	private readonly database: Database

	constructor(path: string) {
		this.database = new Database(path, { create: true })
	}

	pragma(text: string) {
		return this.all(`PRAGMA ${text}`, [])
	}

	exec(sql: string) {
		this.database.exec(sql)
	}

	prepare(sql: string) {
		using statement = this.database.prepare(sql)
		return {
			reader: statement.columnNames.length > 0,
			all: (...values: SQLQueryBindings[]) => this.all(sql, values),
			run: (...values: SQLQueryBindings[]) => this.run(sql, values),
		}
	}

	close() {
		this.database.close(true)
	}

	private all(sql: string, values: SQLQueryBindings[]) {
		using statement = this.database.prepare(sql)
		return statement.all(...values)
	}

	private run(sql: string, values: SQLQueryBindings[]) {
		using statement = this.database.prepare(sql)
		return statement.run(...values)
	}
}
