import type { MigrationInterface, QueryRunner } from 'typeorm'

/** The existing connections stay connected. */
export class Disconnection1766793600000 implements MigrationInterface {
	async up(runner: QueryRunner) {
		await runner.query('ALTER TABLE connections ADD disconnectedAt datetime')
	}

	async down(runner: QueryRunner) {
		await runner.query('ALTER TABLE connections DROP COLUMN disconnectedAt')
	}
}
