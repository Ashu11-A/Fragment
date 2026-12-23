import type { MigrationInterface, QueryRunner } from 'typeorm'

export class Initial1766448000000 implements MigrationInterface {
	async up(runner: QueryRunner) {
		await runner.query(`CREATE TABLE plans (
			id varchar(32) NOT NULL,
			name varchar(64) NOT NULL,
			price int,
			maxBots int,
			maxPlugins int,
			memoryMb int NOT NULL,
			cpu int NOT NULL,
			PRIMARY KEY (id)
		) ENGINE=InnoDB`)
		await runner.query(`CREATE TABLE users (
			id int NOT NULL AUTO_INCREMENT,
			name varchar(128) NOT NULL,
			avatarUrl varchar(512),
			admin tinyint NOT NULL DEFAULT 0,
			licenseVersion varchar(32),
			licenseAcceptedAt datetime,
			planId varchar(32) NOT NULL DEFAULT 'free',
			createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
			PRIMARY KEY (id),
			CONSTRAINT FK_56f2aa669ddbe83eab8a25898b2 FOREIGN KEY (planId) REFERENCES plans(id) ON DELETE NO ACTION ON UPDATE NO ACTION
		) ENGINE=InnoDB`)
		await runner.query(`CREATE TABLE identities (
			id int NOT NULL AUTO_INCREMENT,
			service varchar(16) NOT NULL,
			externalId varchar(255) NOT NULL,
			email varchar(320),
			userId int NOT NULL,
			INDEX IDX_e12e68fd99eabd42036b9b2246 (email),
			UNIQUE INDEX IDX_edc191d94a724a467bc7536532 (userId, service),
			UNIQUE INDEX IDX_982bc432eac42f24c4b60b8c4a (service, externalId),
			PRIMARY KEY (id),
			CONSTRAINT FK_3144d31adb77f8fdd5aecf28f4a FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE ON UPDATE NO ACTION
		) ENGINE=InnoDB`)
		await runner.query(`CREATE TABLE sessions (
			id int NOT NULL AUTO_INCREMENT,
			tokenHash char(64) NOT NULL,
			userAgent varchar(512),
			expiresAt datetime NOT NULL,
			userId int NOT NULL,
			createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
			UNIQUE INDEX IDX_bace6c68efc156fddac9b14bda (tokenHash),
			PRIMARY KEY (id),
			CONSTRAINT FK_57de40bc620f456c7311aa3a1e6 FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE ON UPDATE NO ACTION
		) ENGINE=InnoDB`)
		await runner.query(`CREATE TABLE nodes (
			id int NOT NULL AUTO_INCREMENT,
			name varchar(64) NOT NULL,
			tokenHash char(64) NOT NULL,
			memoryMb int,
			cpu double,
			maintenance tinyint NOT NULL DEFAULT 0,
			createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
			UNIQUE INDEX IDX_f4b50b7712fb3dfaef11ab9421 (tokenHash),
			PRIMARY KEY (id)
		) ENGINE=InnoDB`)
		await runner.query(`CREATE TABLE bots (
			id int NOT NULL AUTO_INCREMENT,
			name varchar(64) NOT NULL,
			token text NOT NULL,
			language varchar(16) NOT NULL DEFAULT 'pt-BR',
			enabled tinyint NOT NULL DEFAULT 1,
			generation int NOT NULL DEFAULT 1,
			credentialVersion int NOT NULL DEFAULT 1,
			status varchar(16),
			statusReason text,
			userId int NOT NULL,
			nodeId int NOT NULL,
			createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
			deletedAt datetime(6),
			PRIMARY KEY (id),
			CONSTRAINT FK_ce06dfaddfec7a65f8531b6218b FOREIGN KEY (userId) REFERENCES users(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
			CONSTRAINT FK_e6fba805d4c6f7c6e6cacb4bb56 FOREIGN KEY (nodeId) REFERENCES nodes(id) ON DELETE NO ACTION ON UPDATE NO ACTION
		) ENGINE=InnoDB`)
		await runner.query(`CREATE TABLE settings (
			id int NOT NULL AUTO_INCREMENT,
			botId int NOT NULL,
			plugin varchar(64) NOT NULL,
			name varchar(128) COLLATE utf8mb4_bin NOT NULL,
			value text NOT NULL,
			secret tinyint NOT NULL DEFAULT 0,
			UNIQUE INDEX IDX_931ac9e70e9f5335be1b0b68bc (botId, plugin, name),
			PRIMARY KEY (id),
			CONSTRAINT FK_b4d5922261f59f1f6c1ffd7b8b7 FOREIGN KEY (botId) REFERENCES bots(id) ON DELETE CASCADE ON UPDATE NO ACTION
		) ENGINE=InnoDB`)
		await runner.query(`CREATE TABLE activities (
			id int NOT NULL AUTO_INCREMENT,
			botId int NOT NULL,
			at datetime(3) NOT NULL,
			level varchar(8) NOT NULL,
			plugin varchar(64),
			message text NOT NULL,
			INDEX IDX_6dcba3389a6114a6079222d703 (at),
			PRIMARY KEY (id),
			CONSTRAINT FK_86f92abb4e7265ebe47c814cf1f FOREIGN KEY (botId) REFERENCES bots(id) ON DELETE CASCADE ON UPDATE NO ACTION
		) ENGINE=InnoDB`)
	}

	async down(runner: QueryRunner) {
		await runner.query('DROP TABLE activities, settings, bots, nodes, sessions, identities, users, plans')
	}
}
