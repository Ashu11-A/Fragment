import { version } from '@fragment/plugin-sdk/package.json' with { type: 'json' }
import { IsNull } from 'typeorm'
import { config } from '../config'
import { Plan } from './entity/Plan'
import { Runtime } from './entity/Runtime'

const plans = [
	{ id: 'free', name: 'Free', price: 0, maxBots: 1, maxPlugins: 3, memoryMb: 512, maxMemoryMb: null, totalMemoryMb: null, cpu: 1 },
	{ id: 'pro', name: 'Pro', price: 2990, maxBots: 5, maxPlugins: null, memoryMb: 2048, maxMemoryMb: null, totalMemoryMb: null, cpu: 2 },
	{ id: 'enterprise', name: 'Enterprise', price: 8990, maxBots: 20, maxPlugins: null, memoryMb: 512, maxMemoryMb: 8192, totalMemoryMb: 16384, cpu: 4 },
]

/** Runs at each start. The limits come from here. A price already saved stays, and a null one is filled. */
export async function seedPlans() {
	await Plan.createQueryBuilder()
		.insert()
		.values(plans)
		.orUpdate(['name', 'maxBots', 'maxPlugins', 'memoryMb', 'maxMemoryMb', 'totalMemoryMb', 'cpu'])
		.execute()
	for (const { id, price } of plans) await Plan.update({ id, price: IsNull() }, { price })
}

/** `BOT_IMAGE` is only the first bot version. The next ones are registered and promoted by an administrator. */
export async function seedRuntime() {
	if (await Runtime.exists()) return
	await Runtime.insert({ image: config.botImage, sdk: version, promoted: true })
}
