import { createPool, type PoolOptions } from 'mysql2'
import { DataSource } from 'typeorm'
import { config } from '../config'
import { Activity } from './entity/Activity'
import { Bot } from './entity/Bot'
import { Identity } from './entity/Identity'
import { Node } from './entity/Node'
import { Plan } from './entity/Plan'
import { Session } from './entity/Session'
import { Setting } from './entity/Setting'
import { User } from './entity/User'
import { Initial1766448000000 } from './migration/Initial'
import { seedPlans } from './seeder'

/** `timezone` only tells mysql2 how to convert dates. The dates that the database itself writes follow the session. */
function createUtcPool(options: PoolOptions) {
	const pool = createPool(options)
	pool.on('connection', connection => connection.query("SET time_zone = '+00:00'"))
	return pool
}

export const dataSource = new DataSource({
	type: 'mariadb',
	connectorPackage: 'mysql2',
	// TypeORM opens the first connection before it gives access to the pool.
	driver: { createPool: createUtcPool },
	url: config.databaseUrl,
	timezone: 'Z',
	entities: [Activity, Bot, Identity, Node, Plan, Session, Setting, User],
	migrations: [Initial1766448000000],
	migrationsRun: true,
	synchronize: false,
})

/** Connects, applies the pending migrations and writes the plans. */
export async function openDatabase() {
	await dataSource.initialize()
	await seedPlans()
}
