import type { MigrationInterface, QueryRunner } from 'typeorm'

/** The existing bots stay without a version of their own, which means the promoted one. */
export class Rollout1766707200000 implements MigrationInterface {
	async up(runner: QueryRunner) {
		await runner.query(`ALTER TABLE bots
			ADD runtimeId int,
			ADD previousRuntimeId int,
			ADD runtimePending tinyint NOT NULL DEFAULT 0,
			ADD CONSTRAINT FK_615b0ac54426a1ca742f3e30081 FOREIGN KEY (runtimeId) REFERENCES runtimes(id) ON DELETE NO ACTION ON UPDATE NO ACTION`)
		await runner.query(`CREATE TABLE rollouts (
			id int NOT NULL AUTO_INCREMENT,
			runtimeId int NOT NULL,
			state varchar(16) NOT NULL DEFAULT 'running',
			moved int NOT NULL DEFAULT 0,
			total int NOT NULL,
			failedBotId int,
			reason text,
			createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
			PRIMARY KEY (id),
			CONSTRAINT FK_ac6582652bf8d787d793f2ef5c7 FOREIGN KEY (runtimeId) REFERENCES runtimes(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
			CONSTRAINT FK_46f1b1c4354639ed6917ff2961c FOREIGN KEY (failedBotId) REFERENCES bots(id) ON DELETE SET NULL ON UPDATE NO ACTION
		) ENGINE=InnoDB`)
	}

	async down(runner: QueryRunner) {
		await runner.query('DROP TABLE rollouts')
		await runner.query('ALTER TABLE bots DROP FOREIGN KEY FK_615b0ac54426a1ca742f3e30081, DROP COLUMN runtimePending, DROP COLUMN previousRuntimeId, DROP COLUMN runtimeId')
	}
}
