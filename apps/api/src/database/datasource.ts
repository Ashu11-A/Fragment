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

export const dataSource = new DataSource({
	type: 'mariadb',
	connectorPackage: 'mysql2',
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
