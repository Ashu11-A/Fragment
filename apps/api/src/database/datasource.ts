import { createPool, type PoolOptions } from 'mysql2'
import { DataSource } from 'typeorm'
import { config } from '../config'
import { Activity } from './entity/Activity'
import { Connection } from './entity/billing/Connection'
import { PaymentEvent } from './entity/billing/PaymentEvent'
import { Payout } from './entity/billing/Payout'
import { Purchase } from './entity/billing/Purchase'
import { Subscription } from './entity/billing/Subscription'
import { Bot } from './entity/Bot'
import { BotPlugin } from './entity/BotPlugin'
import { File } from './entity/File'
import { Identity } from './entity/Identity'
import { Key } from './entity/Key'
import { Node } from './entity/Node'
import { Plan } from './entity/Plan'
import { Plugin } from './entity/Plugin'
import { PluginRelease } from './entity/PluginRelease'
import { Rollout } from './entity/Rollout'
import { Runtime } from './entity/Runtime'
import { Session } from './entity/Session'
import { Setting } from './entity/Setting'
import { User } from './entity/User'
import { Billing1766587423000 } from './migration/Billing'
import { Disconnection1766793600000 } from './migration/Disconnection'
import { Distribution1766534400000 } from './migration/Distribution'
import { Initial1766448000000 } from './migration/Initial'
import { Memory1766620800000 } from './migration/Memory'
import { Rollout1766707200000 } from './migration/Rollout'
import { seedPlans, seedRuntime } from './seeder'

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
	entities: [
		Activity, Bot, BotPlugin, File, Identity, Key, Node, Plan, Plugin, PluginRelease, Rollout, Runtime, Session, Setting, User,
		Connection, PaymentEvent, Payout, Purchase, Subscription,
	],
	migrations: [Initial1766448000000, Distribution1766534400000, Billing1766587423000, Memory1766620800000, Rollout1766707200000, Disconnection1766793600000],
	migrationsRun: true,
	synchronize: false,
})

/** Connects, applies the pending migrations and writes the plans and the first bot version. */
export async function openDatabase() {
	await dataSource.initialize()
	await seedPlans()
	await seedRuntime()
}
