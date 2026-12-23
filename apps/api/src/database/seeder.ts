import { Plan } from './entity/Plan'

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
