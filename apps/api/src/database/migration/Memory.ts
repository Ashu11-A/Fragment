import type { MigrationInterface, QueryRunner } from 'typeorm'

export class Memory1766620800000 implements MigrationInterface {
	async up(runner: QueryRunner) {
		await runner.query('ALTER TABLE plans ADD maxMemoryMb int, ADD totalMemoryMb int')
		await runner.query('ALTER TABLE bots ADD memoryMb int NOT NULL DEFAULT 512')
		// The seeder runs later, so the plans still have the previous memory: 8192 on Enterprise, where each bot goes down to the default.
		await runner.query(`UPDATE bots
			INNER JOIN users ON users.id = bots.userId
			INNER JOIN plans ON plans.id = users.planId
			SET bots.memoryMb = plans.memoryMb
			WHERE plans.id <> 'enterprise'`)
		await runner.query(`UPDATE bots
			INNER JOIN users ON users.id = bots.userId
			SET bots.generation = bots.generation + 1
			WHERE users.planId = 'enterprise'`)
	}

	async down(runner: QueryRunner) {
		await runner.query('ALTER TABLE bots DROP COLUMN memoryMb')
		await runner.query('ALTER TABLE plans DROP COLUMN maxMemoryMb, DROP COLUMN totalMemoryMb')
	}
}
