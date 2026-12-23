import type { MigrationInterface, QueryRunner } from 'typeorm'

export class Init1798049858089 implements MigrationInterface {
	name = 'Init1798049858089'

	async up(queryRunner: QueryRunner) {
		await queryRunner.query('CREATE TABLE "base_guilds" ("guildId" text PRIMARY KEY NOT NULL)')
	}

	async down(queryRunner: QueryRunner) {
		await queryRunner.query('DROP TABLE "base_guilds"')
	}
}
