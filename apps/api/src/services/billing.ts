import { TRPCError } from '@trpc/server'
import type { FastifyBaseLogger } from 'fastify'
import { In, IsNull, LessThan, Not, type EntityManager, type FindOptionsWhere } from 'typeorm'
import { dataSource } from '../database/datasource'
import type { Connection } from '../database/entity/billing/Connection'
import { PaymentEvent } from '../database/entity/billing/PaymentEvent'
import { Purchase } from '../database/entity/billing/Purchase'
import { Subscription } from '../database/entity/billing/Subscription'
import { Identity } from '../database/entity/Identity'
import { Plan } from '../database/entity/Plan'
import { Plugin } from '../database/entity/Plugin'
import { PluginRelease } from '../database/entity/PluginRelease'
import { User } from '../database/entity/User'
import { CURRENCY } from '../types/billing'
import type { NotificationRequest, Payment, PaymentGateway, PaymentService, PurchaseChange, SubscriptionChange } from '../types/billing'
import { capacity } from './capacity'
import { entitlements } from './entitlements'
import { fleet } from './fleet'
import { mercadopago } from './mercadopago'
import { isReturned, readStatus } from './payments'
import { registry } from './registry'
import { sellers } from './sellers'
import { stripe } from './stripe'
import { vault } from './vault'

const FEE_PERCENT = 15
const DAY_MS = 24 * 60 * 60 * 1000
/** The renewal and its notification arrive after the end of the paid period. */
const TOLERANCE_MS = 3 * DAY_MS

const gateways: Record<PaymentService, PaymentGateway | undefined> = { stripe, mercadopago }

/** Sales of plugins and subscriptions of plans. Only a notification confirmed by the service changes what was paid. */
class Billing {
	/** Services in the configuration. */
	readonly services = (['stripe', 'mercadopago'] as const).filter(service => gateways[service])

	/** The last notification of each service, which the next one waits for. */
	private readonly queues = new Map<PaymentService, Promise<unknown>>()

	/** Services in which a plugin can be bought. Without an account of the creator, Mercado Pago has no one to receive the sale. */
	async sellingServices({ price, userId }: Plugin) {
		if (!price) return []
		const receiver = await sellers?.receiver(userId)
		return this.services.filter(service => service !== 'mercadopago' || receiver)
	}

	/** Opens the monthly checkout of a plan and returns its address. */
	async subscribe(userId: number, planId: string, service: PaymentService, email?: string) {
		const gateway = findGateway(service)
		if (await this.findSubscription(userId)) {
			throw new TRPCError({ code: 'CONFLICT', message: 'Sua conta já tem uma assinatura. Para trocar de plano, cancele e assine de novo depois do fim do período pago.' })
		}
		const { name, price } = await Plan.findOneByOrFail({ id: planId })
		if (!price) throw new Error(`The plan ${planId} has no price`)
		const payerEmail = email ?? (await Identity.findOneBy({ userId, email: Not(IsNull()) }))?.email ?? null
		const { id } = await Subscription.save({ userId, planId, service, price })
		const { url, externalId } = await gateway.subscribe({ reference: id, name, price, payerEmail })
		if (externalId) await Subscription.update(id, { externalId })
		return url
	}

	/** Opens the checkout of a plugin and returns its address. */
	async buy(userId: number, key: string, service: PaymentService) {
		const release = await PluginRelease.findOne({ where: { status: 'approved', plugin: { key } }, relations: { plugin: true } })
		if (!release) throw new TRPCError({ code: 'NOT_FOUND', message: 'Plugin não encontrado.' })
		const { plugin } = release
		if (!plugin.price) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: `O plugin "${key}" é gratuito.` })
		if (plugin.userId === userId) throw new TRPCError({ code: 'FORBIDDEN', message: 'Você criou este plugin e não precisa comprá-lo.' })
		if (await entitlements.ownsPlugin(dataSource.manager, userId, plugin)) {
			throw new TRPCError({ code: 'CONFLICT', message: `Sua conta já comprou o plugin "${key}".` })
		}

		const gateway = findGateway(service)
		const connection = service === 'mercadopago' ? await sellers?.receiver(plugin.userId) : null
		if (service === 'mercadopago' && !connection) {
			throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'O criador deste plugin não recebe pelo Mercado Pago. Escolha outra forma de pagamento.' })
		}
		const { price } = plugin
		const { fee, share } = splitPrice(price)
		const { id } = await Purchase.save({ userId, pluginId: plugin.id, service, connectionId: connection?.id, amount: price, fee, share })
		return gateway.sell({ reference: id, name: key, price, fee, sellerToken: readToken(connection) })
	}

	/** The subscription that holds the plan of an account, or null. */
	findSubscription(userId: number) {
		return Subscription.findOneBy({ activeUserId: userId })
	}

	/** Stops the renewal. The plan stays until the end of the paid period. */
	async cancel(userId: number) {
		const subscription = await this.findSubscription(userId)
		if (!subscription?.externalId) throw new TRPCError({ code: 'NOT_FOUND', message: 'Sua conta não tem uma assinatura ativa.' })
		if (subscription.cancelledAt) return
		await this.stopRenewal(subscription)
	}

	/** Asks for the return of a sale to the buyer. The sale stays valid until a notification confirms the refund. */
	async refundSale(id: number) {
		const purchase = await Purchase.findOne({ where: { id }, relations: { connection: true } })
		if (!purchase) throw new TRPCError({ code: 'NOT_FOUND', message: 'Venda não encontrada.' })
		const { service, externalId, status, connection } = purchase
		if (!externalId || !['paid', 'duplicate'].includes(status)) {
			throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Só uma venda paga pode ser reembolsada.' })
		}
		const reason = await findGateway(service).refund(externalId, readToken(connection))
		const refund = { refundStatus: reason ? 'waiting' as const : 'requested' as const, refundReason: reason }
		// The notification can arrive before this, and then no refund is open.
		await Purchase.update({ id, status: In(['paid', 'duplicate']) }, refund)
		return refund
	}

	/** Ends the subscriptions whose paid period is over. The failure of one does not stop the others. */
	async endExpired(log: FastifyBaseLogger) {
		const subscriptions = await Subscription.findBy({ activeUserId: Not(IsNull()), paidUntil: LessThan(new Date()) })
		for (const { id, userId } of subscriptions) {
			await this.expire(id, userId).catch(error => log.error({ err: error, subscriptionId: id }, 'Could not end the subscription'))
		}
		await this.stopCharging({}, log)
	}

	/** Applies a notification once. Any error means that the service has to send it again. */
	async receive(service: PaymentService, request: NotificationRequest, log: FastifyBaseLogger) {
		const gateway = findGateway(service)
		// One at a time: a state read before another one must not be saved after it.
		const result = Promise.resolve(this.queues.get(service)).then(async () => {
			const { id: externalId, change } = await gateway.readNotification(request)
			if (!change) return
			// Each query has to see what another change saved while this one waited for the lock of the account.
			const announce = await dataSource.transaction('READ COMMITTED', async manager => {
				if (await manager.existsBy(PaymentEvent, { service, externalId })) return null
				await manager.insert(PaymentEvent, { service, externalId })
				return change.about === 'subscription'
					? this.applySubscription(manager, service, change, log)
					: this.applyPurchase(manager, service, change, log)
			})
			await announce?.()
			if (change.about === 'subscription') await this.stopCharging({ id: change.reference }, log)
		})
		this.queues.set(service, result.catch(() => {}))
		await result
	}

	/** Returns what tells the nodes of the bots that lost the plugin, to call after the commit, or null. */
	private async applyPurchase(manager: EntityManager, service: PaymentService, { reference: id, payment }: PurchaseChange, log: FastifyBaseLogger): Promise<(() => Promise<void>) | null> {
		const sale = await manager.findOneBy(Purchase, { id, service })
		if (!sale) return null
		await lockUser(manager, sale.userId)
		const purchase = await manager.findOneOrFail(Purchase, { where: { id }, relations: { connection: true, plugin: true } })
		const { userId, pluginId, amount, externalId, paidAt } = purchase
		if (!isExpected(payment, amount)) {
			log.error({ service, purchaseId: id, paymentId: payment.externalId }, 'The amount or the currency of the payment differs from the purchase')
			return null
		}

		const status = readStatus(payment)
		const isConfirmed = !['pending', 'failed'].includes(purchase.status)
		// The buyer can try again in the same checkout, so a purchase can have more than one payment.
		if (isConfirmed && payment.externalId !== externalId) {
			if (status === 'paid') await this.refund(service, payment, purchase.connection, log)
			return null
		}
		// Its refund was already asked for.
		if (purchase.status === 'duplicate' && status === 'paid') {
			await manager.update(Purchase, id, { refunded: payment.refunded })
			return null
		}

		await manager.update(Purchase, id, {
			status,
			externalId: payment.externalId,
			refunded: payment.refunded,
			paidAt: paidAt ?? (status === 'pending' || status === 'failed' ? null : new Date()),
			...status === 'refunded' && { refundStatus: null, refundReason: null },
		})
		if (isReturned(payment)) {
			// The refund of a repeated purchase leaves the other one valid.
			if (await entitlements.ownsPlugin(manager, userId, purchase.plugin)) return null
			const botIds = await registry.revoke(manager, userId, pluginId)
			return () => fleet.change({ id: In(botIds) })
		}
		if (status !== 'paid' || !await manager.existsBy(Purchase, { id: Not(id), userId, pluginId, status: 'paid' })) return null
		const refundReason = await this.refund(service, payment, purchase.connection, log)
		await manager.update(Purchase, id, { status: 'duplicate', refundStatus: refundReason ? 'waiting' : 'requested', refundReason })
		return null
	}

	/** Returns what tells the nodes of a change of plan, to call after the commit, or null. */
	private async applySubscription(manager: EntityManager, service: PaymentService, change: SubscriptionChange, log: FastifyBaseLogger): Promise<(() => Promise<void>) | null> {
		const { reference: id, externalId, payment } = change
		const found = await manager.findOneBy(Subscription, { id, service })
		if (!found) return null
		const { userId } = found
		const user = await lockUser(manager, userId)
		const subscription = await manager.findOneByOrFail(Subscription, { id })
		if (payment && !isExpected(payment, subscription.price)) {
			log.error({ service, subscriptionId: id, paymentId: payment.externalId }, 'The amount or the currency of the payment differs from the subscription')
			return null
		}

		const isLastCharge = payment?.externalId === subscription.paymentId
		if (payment && isLastCharge && subscription.activeUserId && isReturned(payment)) {
			return this.endSubscription(manager, id, userId)
		}

		const paidUntil = change.paidUntil && toSeconds(change.paidUntil)
		const cancelledAt = subscription.cancelledAt ?? (change.cancelled ? new Date() : null)
		await manager.update(Subscription, id, { externalId, cancelledAt })
		// A failed attempt can be reported after the one that worked, and then the paid period is far from its end.
		if (payment?.state === 'failed' && subscription.status === 'active' && paidUntil && paidUntil.getTime() < Date.now() + DAY_MS) {
			await manager.update(Subscription, id, { status: 'late' })
		}
		if (!payment || !paidUntil || readStatus(payment) !== 'paid') return null
		// For example, a dispute decided in favour of the platform gives back the charge that had ended the subscription.
		const isRestored = isLastCharge && subscription.status === 'ended' && paidUntil > new Date()
		const isNewCharge = !isLastCharge && (!subscription.paidUntil || paidUntil > subscription.paidUntil)
		if (!isRestored && !isNewCharge) return null

		const charge = { paymentId: payment.externalId, paidUntil }
		if (await manager.existsBy(Subscription, { id: Not(id), activeUserId: userId })) {
			// The account already pays for another one.
			if (isRestored) return null
			await findGateway(service).cancel(externalId)
			await this.refund(service, payment, null, log)
			await manager.update(Subscription, id, { ...charge, status: 'ended', cancelledAt: cancelledAt ?? new Date() })
			return null
		}
		await manager.update(Subscription, id, { ...charge, status: 'active', activeUserId: userId })
		if (user.planId === subscription.planId) return null
		return capacity.movePlan(manager, userId, subscription.planId)
	}

	private async expire(id: number, userId: number) {
		const announce = await dataSource.transaction('READ COMMITTED', async manager => {
			await lockUser(manager, userId)
			// A payment may have been confirmed since the search.
			const subscription = await manager.findOneByOrFail(Subscription, { id })
			if (!subscription.activeUserId || !isExpired(subscription)) return null
			return this.endSubscription(manager, id, userId)
		})
		await announce?.()
	}

	/** Returns the account to the Free plan. The result tells the nodes, after the commit. */
	private async endSubscription(manager: EntityManager, id: number, userId: number) {
		await manager.update(Subscription, id, { status: 'ended', activeUserId: null })
		return capacity.movePlan(manager, userId, 'free')
	}

	/** Asks the service to stop charging the ended subscriptions. After a failure, the next run of the job asks again. */
	private async stopCharging(where: FindOptionsWhere<Subscription>, log: FastifyBaseLogger) {
		for (const subscription of await Subscription.findBy({ ...where, status: 'ended', cancelledAt: IsNull() })) {
			await this.stopRenewal(subscription).catch(error => log.error({ err: error, subscriptionId: subscription.id }, 'Could not stop the charges of the subscription'))
		}
	}

	private async stopRenewal({ id, service, externalId }: Subscription) {
		if (!externalId) throw new Error('A paid subscription has no identifier')
		await findGateway(service).cancel(externalId)
		await Subscription.update(id, { cancelledAt: new Date() })
	}

	/** Returns a payment to the buyer. It runs before the commit, so that a failure brings the notification again. */
	private async refund(service: PaymentService, { externalId }: Payment, connection: Connection | null, log: FastifyBaseLogger) {
		if (!externalId) throw new Error('A confirmed payment has no identifier')
		const reason = await findGateway(service).refund(externalId, readToken(connection))
		if (reason) log.error({ service, paymentId: externalId, reason }, 'The service refused the refund of a repeated payment')
		return reason
	}
}

/** Divides a price in cents. The half cent goes to the platform. */
export function splitPrice(price: number) {
	const fee = Math.round(price * FEE_PERCENT / 100)
	return { fee, share: price - fee }
}

function findGateway(service: PaymentService) {
	const gateway = gateways[service]
	if (gateway) return gateway
	throw new TRPCError({ code: 'NOT_FOUND', message: 'Esta forma de pagamento não está disponível.' })
}

function readToken(connection: Connection | null | undefined) {
	return connection ? vault.decrypt(connection.accessToken) : null
}

/** The changes of an account in the two services, and its installations, wait for one another. */
function lockUser(manager: EntityManager, id: number) {
	return manager.findOneOrFail(User, { where: { id }, lock: { mode: 'pessimistic_write' } })
}

function isExpected({ amount, currency }: Payment, price: number) {
	return amount === price && currency === CURRENCY
}

/** A cancelled subscription has no renewal to wait for. */
function isExpired({ paidUntil, cancelledAt }: Subscription) {
	return paidUntil !== null && paidUntil.getTime() + (cancelledAt ? 0 : TOLERANCE_MS) <= Date.now()
}

/** The precision of the database, so that a saved date equals the same one read again. */
function toSeconds(date: Date) {
	return new Date(Math.floor(date.getTime() / 1000) * 1000)
}

export const billing = new Billing()
