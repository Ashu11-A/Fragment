import { version } from '@fragment/plugin-sdk/package.json' with { type: 'json' }
import { config } from '../config'
import { Plan } from './entity/Plan'
import { Runtime } from './entity/Runtime'

const plans = [
	{ id: 'free', name: 'Free', price: 0, maxBots: 1, maxPlugins: 3, memoryMb: 512, cpu: 1 },
	{ id: 'pro', name: 'Pro', price: null, maxBots: 5, maxPlugins: null, memoryMb: 2048, cpu: 2 },
	{ id: 'enterprise', name: 'Enterprise', price: null, maxBots: null, maxPlugins: null, memoryMb: 8192, cpu: 4 },
]

/** Runs at each start. The limits come from here; a price already saved stays. */
export async function seedPlans() {
	await Plan.createQueryBuilder()
		.insert()
		.values(plans)
		.orUpdate(['name', 'maxBots', 'maxPlugins', 'memoryMb', 'cpu'])
		.execute()
}

/** `BOT_IMAGE` is only the first bot version. The next ones are registered and promoted by an administrator. */
export async function seedRuntime() {
	if (await Runtime.exists()) return
	await Runtime.insert({ image: config.botImage, sdk: version, promoted: true })
}
