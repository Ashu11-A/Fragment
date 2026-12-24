import type { MigrationInterface, QueryRunner } from 'typeorm'

export class Billing1766587423000 implements MigrationInterface {
	async up(runner: QueryRunner) {
		await runner.query('ALTER TABLE plugins ADD price int NOT NULL DEFAULT 0')
		await runner.query(`CREATE TABLE subscriptions (
			id int NOT NULL AUTO_INCREMENT,
			userId int NOT NULL,
			activeUserId int,
			planId varchar(32) NOT NULL,
			service varchar(16) NOT NULL,
			externalId varchar(255) COLLATE utf8mb4_bin,
			paymentId varchar(255) COLLATE utf8mb4_bin,
			price int NOT NULL,
			status varchar(16) NOT NULL DEFAULT 'pending',
			paidUntil datetime,
			cancelledAt datetime,
			createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
			UNIQUE INDEX IDX_bcd511099030f396d69fb8e816 (activeUserId),
			UNIQUE INDEX IDX_1a48a55fba900ac0e93da6a74e (service, externalId),
			PRIMARY KEY (id),
			CONSTRAINT FK_fbdba4e2ac694cf8c9cecf4dc84 FOREIGN KEY (userId) REFERENCES users(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
			CONSTRAINT FK_7536cba909dd7584a4640cad7d5 FOREIGN KEY (planId) REFERENCES plans(id) ON DELETE NO ACTION ON UPDATE NO ACTION
		) ENGINE=InnoDB`)
		await runner.query(`CREATE TABLE payment_events (
			id int NOT NULL AUTO_INCREMENT,
			service varchar(16) NOT NULL,
			externalId varchar(255) COLLATE utf8mb4_bin NOT NULL,
			createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
			UNIQUE INDEX IDX_935797f388f23f827e7667af5e (service, externalId),
			PRIMARY KEY (id)
		) ENGINE=InnoDB`)
		await runner.query(`CREATE TABLE connections (
			id int NOT NULL AUTO_INCREMENT,
			userId int NOT NULL,
			externalId varchar(64) NOT NULL,
			accessToken text NOT NULL,
			refreshToken text NOT NULL,
			expiresAt datetime NOT NULL,
			lost tinyint NOT NULL DEFAULT 0,
			connectedAt datetime(6) NOT NULL,
			UNIQUE INDEX IDX_497cd5dfbf6408250e01ed2274 (externalId, userId),
			PRIMARY KEY (id),
			CONSTRAINT FK_c8ee0b9afe383566cbe9243a09f FOREIGN KEY (userId) REFERENCES users(id) ON DELETE NO ACTION ON UPDATE NO ACTION
		) ENGINE=InnoDB`)
		await runner.query(`CREATE TABLE payouts (
			id int NOT NULL AUTO_INCREMENT,
			userId int NOT NULL,
			amount int NOT NULL,
			adminId int NOT NULL,
			createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
			PRIMARY KEY (id),
			CONSTRAINT FK_815d7904b1dbea552a57247bebf FOREIGN KEY (userId) REFERENCES users(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
			CONSTRAINT FK_e313b3915c82eeff70fddbd123e FOREIGN KEY (adminId) REFERENCES users(id) ON DELETE NO ACTION ON UPDATE NO ACTION
		) ENGINE=InnoDB`)
		await runner.query(`CREATE TABLE purchases (
			id int NOT NULL AUTO_INCREMENT,
			userId int NOT NULL,
			pluginId int NOT NULL,
			service varchar(16) NOT NULL,
			externalId varchar(255) COLLATE utf8mb4_bin,
			connectionId int,
			amount int NOT NULL,
			fee int NOT NULL,
			share int NOT NULL,
			refunded int NOT NULL DEFAULT 0,
			status varchar(16) NOT NULL DEFAULT 'pending',
			refundStatus varchar(16),
			refundReason text,
			payoutId int,
			settled int NOT NULL DEFAULT 0,
			paidAt datetime,
			createdAt datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
			UNIQUE INDEX IDX_cac994c9229093cfa83a5848ab (service, externalId),
			PRIMARY KEY (id),
			CONSTRAINT FK_341f0dbe584866284359f30f3da FOREIGN KEY (userId) REFERENCES users(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
			CONSTRAINT FK_e55428a26f1573ff6792132074d FOREIGN KEY (pluginId) REFERENCES plugins(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
			CONSTRAINT FK_b4ca5f9e08dec5ccf5e5a8a644a FOREIGN KEY (connectionId) REFERENCES connections(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
			CONSTRAINT FK_5b589cc1f42ea9621e715943fd6 FOREIGN KEY (payoutId) REFERENCES payouts(id) ON DELETE NO ACTION ON UPDATE NO ACTION
		) ENGINE=InnoDB`)
	}

	async down(runner: QueryRunner) {
		await runner.query('DROP TABLE purchases, payouts, connections, payment_events, subscriptions')
		await runner.query('ALTER TABLE plugins DROP COLUMN price')
	}
}
