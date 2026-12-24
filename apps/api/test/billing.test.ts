import { afterAll, beforeAll, expect, setSystemTime, test } from 'bun:test'
import { createHmac, randomUUID } from 'node:crypto'
import fastify from 'fastify'
import { router } from '../routes'
import { notify } from '../routes/billing/notify'
import { config } from '../src/config'
import { dataSource, openDatabase } from '../src/database/datasource'
import { Connection } from '../src/database/entity/billing/Connection'
import { PaymentEvent } from '../src/database/entity/billing/PaymentEvent'
import { Payout } from '../src/database/entity/billing/Payout'
import { Purchase } from '../src/database/entity/billing/Purchase'
import { Subscription } from '../src/database/entity/billing/Subscription'
import { Bot } from '../src/database/entity/Bot'
import { BotPlugin } from '../src/database/entity/BotPlugin'
import { File } from '../src/database/entity/File'
import { Node } from '../src/database/entity/Node'
import { Plugin } from '../src/database/entity/Plugin'
import { PluginRelease } from '../src/database/entity/PluginRelease'
import { Session } from '../src/database/entity/Session'
import { User } from '../src/database/entity/User'
import { hash } from '../src/services/accounts'
import { vault } from '../src/services/vault'
import type { PaymentService } from '../src/types/billing'

const PRICE = 1990
const SHARE = 1691
const PLAN_PRICE = 2990
const NOW = new Date('2030-01-01T00:00:00Z')
const PERIOD_END = new Date('2030-02-01T00:00:00Z')

const app = fastify()
/** What was paid in the fake services. An item is `purchase-<id>` or `subscription-<id>`, and it also names its payment. */
const paid = new Set<string>()
/** Payments that the API asked to return. */
const refunds: string[] = []
const priceOf = (item: string) => item.startsWith('purchase') ? PRICE : PLAN_PRICE

const stripe = Bun.serve({
	port: 0,
	hostname: '127.0.0.1',
	routes: {
		'/v1/checkout/sessions': { POST: () => Response.json({ url: 'https://stripe.test' }) },
		'/v1/checkout/sessions/:item': ({ params: { item } }) => Response.json({
			metadata: metadataOf(item),
			mode: item.startsWith('purchase') ? 'payment' : 'subscription',
			payment_status: paid.has(item) ? 'paid' : 'unpaid',
			amount_total: priceOf(item),
			currency: 'brl',
			subscription: item.startsWith('purchase') ? null : item,
			payment_intent: item.startsWith('purchase') ? { id: item, status: paid.has(item) ? 'succeeded' : 'processing' } : null,
		}),
		'/v1/payment_intents/:item': ({ params: { item } }) => Response.json({
			id: item,
			metadata: metadataOf(item),
			amount_received: priceOf(item),
			currency: 'brl',
			latest_charge: { amount_refunded: 0, disputed: false },
		}),
		'/v1/subscriptions/:item': ({ params: { item } }) => Response.json({
			metadata: metadataOf(item),
			status: 'active',
			cancel_at: null,
			cancel_at_period_end: false,
			latest_invoice: invoiceOf(item),
		}),
		'/v1/invoices': ({ url }) => Response.json({ data: [invoiceOf(new URL(url).searchParams.get('subscription')!)] }),
		'/v1/refunds': {
			POST: async request => {
				refunds.push(await request.text())
				return Response.json({ status: 'pending' })
			},
		},
	},
})

const mercadopago = Bun.serve({
	port: 0,
	hostname: '127.0.0.1',
	routes: {
		'/checkout/preferences': { POST: () => Response.json({ init_point: 'https://mercadopago.test' }) },
		'/preapproval': {
			POST: async request => Response.json({ id: (await request.json() as { external_reference: string }).external_reference, init_point: 'https://mercadopago.test' }),
		},
		'/preapproval/:item': ({ params: { item } }) => Response.json({ id: item, status: 'authorized', external_reference: item }),
		'/authorized_payments/:item': ({ params: { item } }) => Response.json({ preapproval_id: item, debit_date: NOW, payment: { id: item } }),
		'/v1/payments/:item': ({ params: { item } }) => Response.json({
			id: item,
			status: paid.has(item) ? 'approved' : 'pending',
			external_reference: item,
			collector_id: 1,
			currency_id: 'BRL',
			transaction_amount: priceOf(item) / 100,
		}),
		'/v1/payments/:item/refunds': {
			POST: ({ params: { item } }) => {
				refunds.push(item)
				return Response.json({ status: 'approved' })
			},
		},
	},
})

beforeAll(async () => {
	setSystemTime(NOW)
	config.stripe!.url = stripe.url.href
	config.mercadopago!.url = mercadopago.url.href
	await openDatabase()
	await app.register(notify)
})

afterAll(async () => {
	await Promise.all([app.close(), stripe.stop(true), mercadopago.stop(true)])
	await dataSource.destroy()
	setSystemTime()
})

function metadataOf(item: string) {
	return { fragment_reference: item.split('-')[1] }
}

function invoiceOf(item: string) {
	return {
		amount_due: PLAN_PRICE,
		currency: 'brl',
		lines: { data: [{ period: { end: PERIOD_END.getTime() / 1000 } }] },
		payments: { data: [{ status: 'paid', payment: { payment_intent: item } }] },
	}
}

function signIn(user: User) {
	return router.createCaller({ session: Session.create({ user }) })
}

/** Transactions that wait for a lock. */
async function countWaiting() {
	const [{ Value }] = await dataSource.query("SHOW GLOBAL STATUS LIKE 'Innodb_row_lock_current_waits'")
	return Number(Value)
}

/** A paid plugin with a published version. */
async function publish() {
	const creator = await User.save({ name: 'Creator' })
	const key = `plugin-${randomUUID()}`
	const plugin = await Plugin.save({ key, userId: creator.id, price: PRICE })
	const sha256 = hash(key)
	await File.insert({ sha256, size: 1 })
	const manifest = { key, version: '1.0.0', sdk: '^2.0.0', dependencies: {}, envs: [], intents: [], commands: [], events: [], crons: [], components: [], tables: [] }
	await PluginRelease.insert({ pluginId: plugin.id, version: '1.0.0', manifest, sha256, status: 'approved' })
	return { creator, plugin }
}

/** Saves a Mercado Pago account of a creator and returns its id. */
async function connect(userId: number, connectedAt: Date) {
	const { identifiers: [connection] } = await Connection.insert({
		userId,
		externalId: randomUUID(),
		accessToken: vault.encrypt('access'),
		refreshToken: vault.encrypt('refresh'),
		expiresAt: PERIOD_END,
		connectedAt,
	})
	return connection!.id as number
}

/** Delivers a notification about an item and returns the status of the answer. */
async function deliver(service: PaymentService, item: string, id: string, secret = config[service]!.webhookSecret) {
	const time = NOW.getTime() / 1000
	const sign = (content: string) => createHmac('sha256', secret).update(content).digest('hex')
	const type = item.startsWith('purchase') ? 'payment' : 'subscription_authorized_payment'
	const payload = JSON.stringify(service === 'stripe'
		? { id, type: 'checkout.session.completed', data: { object: { id: item } } }
		: { id, type, data: { id: item } })
	const { statusCode } = await app.inject({
		method: 'POST',
		url: `/notifications/${service}?data.id=${item}`,
		payload,
		headers: {
			'content-type': 'application/json',
			...service === 'stripe'
				? { 'stripe-signature': `t=${time},v1=${sign(`${time}.${payload}`)}` }
				: { 'x-request-id': id, 'x-signature': `ts=${time},v1=${sign(`id:${item};request-id:${id};ts:${time};`)}` },
		},
	})
	return statusCode
}

// CRIT-1. Nothing else would warn: the creator only receives more.
test('a sale enters a single payout, registered in sequence or at the same time', async () => {
	const { creator, plugin } = await publish()
	const admin = await User.save({ name: 'Admin', admin: true })
	const buyer = await User.save({ name: 'Buyer' })
	const sell = () => Purchase.save({ userId: buyer.id, pluginId: plugin.id, service: 'stripe', amount: PRICE, fee: PRICE - SHARE, share: SHARE, status: 'paid', paidAt: NOW })
	const register = (amount: number) => signIn(admin).admin.registerPayout({ userId: creator.id, amount })

	const sales = [await sell(), await sell()]
	const { results } = await dataSource.transaction(async manager => {
		// Held until both wait for the creator, so that they always run at the same time.
		await manager.findOneOrFail(User, { where: { id: creator.id }, lock: { mode: 'pessimistic_write' } })
		const results = Promise.allSettled([register(2 * SHARE), register(2 * SHARE)])
		while (await countWaiting() < 2) await Bun.sleep(5)
		return { results }
	})
	expect((await results).filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
	const [first, ...others] = await Payout.findBy({ userId: creator.id })
	expect(others).toBeEmpty()
	expect(first).toMatchObject({ amount: 2 * SHARE, adminId: admin.id })

	await expect(register(2 * SHARE)).rejects.toMatchObject({ code: 'CONFLICT' })
	const next = await sell()
	await expect(register(3 * SHARE)).rejects.toMatchObject({ code: 'CONFLICT' })
	await register(SHARE)
	const second = await Payout.findOneByOrFail({ userId: creator.id, amount: SHARE })
	const payoutOf = async ({ id }: Purchase) => (await Purchase.findOneByOrFail({ id })).payoutId
	expect(await Promise.all([...sales, next].map(payoutOf))).toEqual([first!.id, first!.id, second.id])
	expect((await signIn(creator).billing.sales()).balance).toBe(0)
})

// CRIT-2. Nothing else would warn: the customer does not complain.
test.each(['stripe', 'mercadopago'] as const)('only a signed notification of a paid checkout credits, and only once (%s)', async service => {
	const { creator, plugin } = await publish()
	await connect(creator.id, NOW)
	const buyer = await User.save({ name: 'Buyer' })
	const node = await Node.save({ name: 'Node', tokenHash: randomUUID() })
	const bot = await Bot.save({ name: 'Bot', token: 'encrypted', userId: buyer.id, nodeId: node.id })
	const account = signIn(buyer)
	const install = () => account.bots.installPlugin({ id: bot.id, plugin: plugin.key, version: '1.0.0', variables: {} })

	await account.billing.buy({ key: plugin.key, service })
	const { id: purchaseId } = await Purchase.findOneByOrFail({ userId: buyer.id })
	const purchase = `purchase-${purchaseId}`
	expect(await deliver(service, purchase, randomUUID())).toBe(204)
	await expect(install()).rejects.toMatchObject({ code: 'FORBIDDEN' })

	paid.add(purchase)
	const event = randomUUID()
	expect(await deliver(service, purchase, event, 'another secret')).not.toBe(204)
	await expect(install()).rejects.toMatchObject({ code: 'FORBIDDEN' })

	expect(await Promise.all([deliver(service, purchase, event), deliver(service, purchase, event)])).toEqual([204, 204])
	const sold = await Purchase.findOneByOrFail({ id: purchaseId })
	expect(sold).toMatchObject({ status: 'paid', share: SHARE, refundStatus: null })
	expect(await deliver(service, purchase, event)).toBe(204)
	expect(await Purchase.findBy({ userId: buyer.id })).toEqual([sold])
	expect((await signIn(creator).billing.sales()).balance).toBe(service === 'stripe' ? SHARE : 0)
	expect(await PaymentEvent.countBy({ service, externalId: event })).toBe(1)
	await install()
	expect(await BotPlugin.existsBy({ botId: bot.id, pluginId: plugin.id })).toBe(true)

	await account.billing.subscribe({ planId: 'pro', service, payerEmail: 'buyer@example.com' })
	const { id: subscriptionId } = await Subscription.findOneByOrFail({ userId: buyer.id })
	const subscription = `subscription-${subscriptionId}`
	paid.add(subscription)
	const charge = randomUUID()
	expect(await Promise.all([deliver(service, subscription, charge), deliver(service, subscription, charge)])).toEqual([204, 204])
	const active = await Subscription.findOneByOrFail({ id: subscriptionId })
	expect(active).toMatchObject({ status: 'active', activeUserId: buyer.id, paidUntil: PERIOD_END })
	expect(await deliver(service, subscription, charge)).toBe(204)
	expect(await Subscription.findBy({ userId: buyer.id })).toEqual([active])
	expect(refunds).toBeEmpty()
})

// CRIT-1 of the payment screens. Nothing else would warn: the sale looks normal, but another account receives it.
test('a disconnection stops the sales through Mercado Pago and keeps the accounts of the older sales', async () => {
	const { creator, plugin } = await publish()
	const buyer = await User.save({ name: 'Buyer' })
	const accounts = [await connect(creator.id, new Date(NOW.getTime() - 1000)), await connect(creator.id, NOW)]
	const sales = await Promise.all(accounts.map(connectionId => Purchase.save({
		userId: buyer.id, pluginId: plugin.id, service: 'mercadopago', connectionId, amount: PRICE, fee: PRICE - SHARE, share: SHARE, status: 'paid', paidAt: NOW,
	})))
	const listServices = async () => (await signIn(buyer).plugins.get({ key: plugin.key })).services
	expect(await listServices()).toEqual(['stripe', 'mercadopago'])

	await signIn(creator).billing.disconnect()
	expect(await listServices()).toEqual(['stripe'])
	const connectionOf = async ({ id }: Purchase) => (await Purchase.findOneOrFail({ where: { id }, relations: { connection: true } })).connection?.id
	expect(await Promise.all(sales.map(connectionOf))).toEqual(accounts)
})
