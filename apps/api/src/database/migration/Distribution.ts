import type { MigrationInterface, QueryRunner } from 'typeorm'

export class Distribution1766534400000 implements MigrationInterface {
	async up(runner: QueryRunner) {
		await runner.query(`CREATE TABLE plugins (
			id int NOT NULL AUTO_INCREMENT,
			\`key\` varchar(64) NOT NULL,
			userId int NOT NULL,
			createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
			UNIQUE INDEX IDX_c4bf706fac19c744a41e79f106 (\`key\`),
			PRIMARY KEY (id),
			CONSTRAINT FK_57831cdaa1dd43cb817a8159c57 FOREIGN KEY (userId) REFERENCES users(id) ON DELETE NO ACTION ON UPDATE NO ACTION
		) ENGINE=InnoDB`)
		await runner.query(`CREATE TABLE files (
			sha256 char(64) NOT NULL,
			size int NOT NULL,
			createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
			PRIMARY KEY (sha256)
		) ENGINE=InnoDB`)
		await runner.query(`CREATE TABLE plugin_releases (
			id int NOT NULL AUTO_INCREMENT,
			pluginId int NOT NULL,
			version varchar(64) COLLATE utf8mb4_bin NOT NULL,
			manifest json NOT NULL,
			sha256 char(64) NOT NULL,
			status varchar(16) NOT NULL DEFAULT 'pending',
			signature varchar(88),
			reason text,
			createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
			UNIQUE INDEX IDX_9f8f66be196a80b480f0f4e6e2 (pluginId, version),
			PRIMARY KEY (id),
			CONSTRAINT FK_c5f01f7760ceeb11bf4e8f06dc7 FOREIGN KEY (pluginId) REFERENCES plugins(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
			CONSTRAINT FK_a33e5eafa00fccfd0f24cca34e7 FOREIGN KEY (sha256) REFERENCES files(sha256) ON DELETE NO ACTION ON UPDATE NO ACTION
		) ENGINE=InnoDB`)
		await runner.query(`CREATE TABLE bot_plugins (
			id int NOT NULL AUTO_INCREMENT,
			botId int NOT NULL,
			pluginId int NOT NULL,
			releaseId int NOT NULL,
			confirmedReleaseId int,
			failure text,
			UNIQUE INDEX IDX_ae4b0eeae8248e20b2507128dd (botId, pluginId),
			PRIMARY KEY (id),
			CONSTRAINT FK_f95bd2ec248904f6bd6dc3be28c FOREIGN KEY (botId) REFERENCES bots(id) ON DELETE CASCADE ON UPDATE NO ACTION,
			CONSTRAINT FK_2bfc129a3aa014dab9bd38e83d6 FOREIGN KEY (pluginId) REFERENCES plugins(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
			CONSTRAINT FK_42d038c9a1a88ee2d1313e52bfe FOREIGN KEY (releaseId) REFERENCES plugin_releases(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
			CONSTRAINT FK_bbe528b0c21a8707d764929634f FOREIGN KEY (confirmedReleaseId) REFERENCES plugin_releases(id) ON DELETE NO ACTION ON UPDATE NO ACTION
		) ENGINE=InnoDB`)
		await runner.query(`CREATE TABLE runtimes (
			id int NOT NULL AUTO_INCREMENT,
			image varchar(512) NOT NULL,
			sdk varchar(64) NOT NULL,
			promoted tinyint NOT NULL DEFAULT 0,
			createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
			PRIMARY KEY (id)
		) ENGINE=InnoDB`)
		await runner.query(`CREATE TABLE \`keys\` (
			id int NOT NULL AUTO_INCREMENT,
			name varchar(64) NOT NULL,
			scope varchar(32) NOT NULL,
			tokenHash char(64) NOT NULL,
			userId int NOT NULL,
			createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
			UNIQUE INDEX IDX_1401107b1ee85510fc19bf1b32 (tokenHash),
			PRIMARY KEY (id),
			CONSTRAINT FK_d66070b078b2628e8e2138f63e5 FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE ON UPDATE NO ACTION
		) ENGINE=InnoDB`)
	}

	async down(runner: QueryRunner) {
		await runner.query('DROP TABLE `keys`, runtimes, bot_plugins, plugin_releases, files, plugins')
	}
}
