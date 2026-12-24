import { createHmac, timingSafeEqual } from 'node:crypto'
import { TRPCError } from '@trpc/server'
import { z } from 'zod'
import { config } from '../config'
import { CURRENCY } from '../types/billing'
import type { NotificationRequest, OpenSubscription, Payment, PaymentGateway, PaymentNotification, PlanCheckout, PluginCheckout, PurchaseChange, SubscriptionChange } from '../types/billing'
import type { StripeAccount } from '../types/config'
import { isReturned, returnUrl } from './payments'

const API_URL = 'https://api.stripe.com'
/** Fixes the format of the answers, whatever the version chosen in the account. */
const API_VERSION = '2026-12-16.endive'
const REQUEST_LIMIT_MS = 10_000
/** The one of the official libraries. */
const TOLERANCE_SECONDS = 5 * 60

/** Metadata key with the id of the row. Other sales of the same Stripe account do not have it. */
const REFERENCE = 'fragment_reference'

/** An inquiry (`warning_*`) takes no money, and `won` gives it back. */
const chargebacks = ['needs_response', 'under_review', 'appeal_needs_response', 'appeal_under_review', 'lost']
const lateStatuses = ['past_due', 'unpaid']
const endedStatuses = ['canceled', 'incomplete_expired']

const refusals: Record<string, string> = {
	balance_insufficient: 'A conta da Stripe não tem saldo para o reembolso.',
	charge_disputed: 'O pagamento está em contestação.',
	refund_disputed_payment: 'O pagamento está em contestação.',
}

const metadata = z.object({ [REFERENCE]: z.coerce.number().optional() })
const listOf = <Item extends z.ZodType>(item: Item) => z.object({ data: z.array(item) })

const checkoutPage = z.object({ url: z.string() })
const checkoutSession = z.object({
	metadata,
	mode: z.string(),
	payment_status: z.string(),
	amount_total: z.number(),
	currency: z.string(),
	subscription: z.string().nullable(),
	payment_intent: z.object({ id: z.string(), status: z.string() }).nullable(),
})
const paymentIntent = z.object({
	id: z.string(),
	metadata,
	amount_received: z.number(),
	currency: z.string(),
	latest_charge: z.object({ amount_refunded: z.number(), disputed: z.boolean() }),
})
const invoice = z.object({
	amount_due: z.number(),
	currency: z.string(),
	lines: listOf(z.object({ period: z.object({ end: z.number() }) })),
	payments: listOf(z.object({ status: z.string(), payment: z.object({ payment_intent: z.string().optional() }) })),
})
const invoiceOrigin = z.object({
	parent: z.object({ subscription_details: z.object({ subscription: z.string() }).nullish() }).nullable(),
})
const subscriptionState = z.object({
	metadata,
	status: z.string(),
	cancel_at: z.number().nullable(),
	cancel_at_period_end: z.boolean(),
	latest_invoice: invoice,
})
const refundResult = z.object({ status: z.string(), failure_reason: z.string().nullish() })
const failure = z.object({ error: z.object({ type: z.string(), code: z.string().nullish() }) })

const event = z.object({ id: z.string(), type: z.string(), data: z.object({ object: z.unknown() }) })
const subject = z.object({ id: z.string() })
/** A charge, a refund or a dispute. */
const returned = z.object({ payment_intent: z.string().nullable(), charge: z.string().nullish() })

/** An answer that is not a success. The text of Stripe stays out, because it can have a part of the key or data of the buyer. */
class StripeError extends Error {
	constructor(readonly status: number, readonly code: string, request: string) {
		super(`Stripe answered ${status} (${code}) to ${request}`)
	}
}

/** The formats of Stripe. The platform receives every sale, and pays the creators by hand. */
class Stripe implements PaymentGateway {
	constructor(private readonly account: StripeAccount) {}

	async subscribe({ reference, name, price, payerEmail }: PlanCheckout): Promise<OpenSubscription> {
		const url = await this.openCheckout(name, price, {
			'mode': 'subscription',
			'line_items[0][price_data][recurring][interval]': 'month',
			[`metadata[${REFERENCE}]`]: String(reference),
			[`subscription_data[metadata][${REFERENCE}]`]: String(reference),
			...payerEmail && { customer_email: payerEmail },
		})
		return { url, externalId: null }
	}

	sell({ reference, name, price }: PluginCheckout) {
		return this.openCheckout(name, price, {
			mode: 'payment',
			[`metadata[${REFERENCE}]`]: String(reference),
			[`payment_intent_data[metadata][${REFERENCE}]`]: String(reference),
		}, name)
	}

	/** At the end of the period when it is paid, and at once when it is not, because Stripe would keep trying to charge it. */
	async cancel(subscriptionId: string) {
		const path = `/v1/subscriptions/${subscriptionId}`
		const { status } = await this.request('GET', path, z.object({ status: z.string() }))
		if (endedStatuses.includes(status)) return
		if (status === 'active') await this.request('POST', path, subject, { cancel_at_period_end: 'true' })
		else await this.request('DELETE', path, subject)
	}

	async refund(paymentId: string) {
		try {
			const { status, failure_reason: reason } = await this.request('POST', '/v1/refunds', refundResult, { payment_intent: paymentId })
			return status === 'failed' || status === 'canceled' ? `A Stripe recusou o reembolso (${reason ?? status}).` : null
		} catch (error) {
			// An earlier request worked and its answer was lost.
			if (error instanceof StripeError && error.code === 'charge_already_refunded') return null
			// The other statuses are about the key, the limit of requests or a failure of Stripe, and not about the payment.
			if (!(error instanceof StripeError) || ![400, 402].includes(error.status)) throw error
			return refusals[error.code] ?? `A Stripe recusou o reembolso (${error.code}).`
		}
	}

	async readNotification({ body, headers }: NotificationRequest): Promise<PaymentNotification> {
		this.checkSignature(body, String(headers['stripe-signature']))
		const { id, type, data } = event.parse(JSON.parse(body.toString('utf8')))
		return { id, change: await this.readChange(type, data.object) }
	}

	/** Uses only the ids of the notification and reads the rest in Stripe, because the notifications can arrive out of order. */
	private async readChange(type: string, object: unknown): Promise<PurchaseChange | SubscriptionChange | null> {
		switch (type) {
			case 'checkout.session.completed':
			case 'checkout.session.async_payment_succeeded':
			case 'checkout.session.async_payment_failed':
			case 'checkout.session.expired':
				return this.readCheckout(subject.parse(object).id)
			case 'invoice.paid':
			case 'invoice.payment_failed':
				return this.readInvoice(subject.parse(object).id)
			case 'customer.subscription.updated':
			case 'customer.subscription.deleted': {
				const change = await this.readSubscription(subject.parse(object).id)
				return change && { ...change, payment: null }
			}
			case 'charge.refunded':
			case 'refund.failed':
			case 'charge.dispute.created':
			case 'charge.dispute.updated':
			case 'charge.dispute.funds_withdrawn':
			case 'charge.dispute.closed':
				return this.readReturn(returned.parse(object))
			default:
				return null
		}
	}

	private async readCheckout(id: string): Promise<PurchaseChange | SubscriptionChange | null> {
		const session = await this.request('GET', `/v1/checkout/sessions/${id}`, checkoutSession, { 'expand[]': 'payment_intent' })
		const { [REFERENCE]: reference } = session.metadata
		// A checkout of a plan that expired created no subscription, and there is nothing to change.
		if (session.mode === 'subscription') return session.subscription ? this.readSubscription(session.subscription) : null
		if (!reference) return null

		const intent = session.payment_intent
		if (intent && session.payment_status === 'paid') {
			return { about: 'purchase', reference, payment: await this.readPayment(await this.readIntent(intent.id)) }
		}
		// The checkout is over here: without a payment in progress, nothing else will confirm it.
		const isOver = !intent || ['requires_payment_method', 'canceled'].includes(intent.status)
		return {
			about: 'purchase',
			reference,
			payment: {
				externalId: intent?.id ?? null,
				state: isOver ? 'failed' : 'pending',
				amount: session.amount_total,
				currency: session.currency.toUpperCase(),
				refunded: 0,
			},
		}
	}

	private async readInvoice(id: string) {
		const { parent } = await this.request('GET', `/v1/invoices/${id}`, invoiceOrigin)
		const subscriptionId = parent?.subscription_details?.subscription
		return subscriptionId ? this.readSubscription(subscriptionId) : null
	}

	/** A charge has no invoice: a sale has the reference in the payment, and a subscription is found through Invoice Payments. */
	private async readReturn({ payment_intent, charge }: z.infer<typeof returned>): Promise<PurchaseChange | SubscriptionChange | null> {
		const intentId = payment_intent ?? (charge ? (await this.request('GET', `/v1/charges/${charge}`, returned)).payment_intent : null)
		if (!intentId) return null
		const intent = await this.readIntent(intentId)
		const { [REFERENCE]: reference } = intent.metadata
		if (reference) return { about: 'purchase', reference, payment: await this.readPayment(intent) }

		const { data: [origin] } = await this.request('GET', '/v1/invoice_payments', listOf(z.object({ invoice: z.string() })), {
			'payment[type]': 'payment_intent',
			'payment[payment_intent]': intentId,
			'status': 'paid',
		})
		return origin ? this.readInvoice(origin.invoice) : null
	}

	private async readSubscription(id: string): Promise<SubscriptionChange | null> {
		const subscription = await this.request('GET', `/v1/subscriptions/${id}`, subscriptionState, { 'expand[]': 'latest_invoice.payments' })
		const { [REFERENCE]: reference } = subscription.metadata
		if (!reference) return null
		// The most recent comes first. The period of the subscription does not serve: it advances before the charge is paid.
		const { data: [paid] } = await this.request('GET', '/v1/invoices', listOf(invoice), {
			'subscription': id,
			'status': 'paid',
			'limit': '1',
			'expand[]': 'data.payments',
		})
		return {
			about: 'subscription',
			reference,
			externalId: id,
			cancelled: endedStatuses.includes(subscription.status) || subscription.cancel_at_period_end || subscription.cancel_at !== null,
			paidUntil: paid ? new Date(Math.max(...paid.lines.data.map(({ period }) => period.end)) * 1000) : null,
			payment: await this.readLastCharge(subscription, paid),
		}
	}

	/** The last paid charge, or the renewal that failed after it. A paid one that was returned comes first, because it ends the subscription. */
	private async readLastCharge({ status, latest_invoice: latest }: z.infer<typeof subscriptionState>, paid?: z.infer<typeof invoice>): Promise<Payment | null> {
		const isLate = lateStatuses.includes(status)
		if (paid) {
			const intentId = paid.payments.data.find(item => item.status === 'paid')?.payment.payment_intent
			// An invoice marked as paid by hand has no payment.
			const payment = intentId ? await this.readPayment(await this.readIntent(intentId)) : null
			if (!isLate || (payment && isReturned(payment))) return payment
		}
		return {
			externalId: latest.payments.data[0]?.payment.payment_intent ?? null,
			state: isLate || endedStatuses.includes(status) ? 'failed' : 'pending',
			amount: latest.amount_due,
			currency: latest.currency.toUpperCase(),
			refunded: 0,
		}
	}

	/** Reads a payment that was confirmed, with what happened to it later. */
	private async readPayment({ id, amount_received: amount, currency, latest_charge: charge }: z.infer<typeof paymentIntent>): Promise<Payment> {
		// `disputed` stays true after the decision, which is only in the dispute.
		const disputes = charge.disputed
			? await this.request('GET', '/v1/disputes', listOf(z.object({ status: z.string() })), { payment_intent: id })
			: { data: [] }
		return {
			externalId: id,
			state: disputes.data.some(({ status }) => chargebacks.includes(status)) ? 'disputed' : 'paid',
			amount,
			currency: currency.toUpperCase(),
			refunded: charge.amount_refunded,
		}
	}

	private readIntent(id: string) {
		return this.request('GET', `/v1/payment_intents/${id}`, paymentIntent, { 'expand[]': 'latest_charge' })
	}

	private async openCheckout(name: string, price: number, params: Record<string, string>, plugin?: string) {
		const { url } = await this.request('POST', '/v1/checkout/sessions', checkoutPage, {
			'line_items[0][quantity]': '1',
			'line_items[0][price_data][currency]': CURRENCY.toLowerCase(),
			'line_items[0][price_data][unit_amount]': String(price),
			'line_items[0][price_data][product_data][name]': name,
			// Without it, the buyer could pay in another currency.
			'adaptive_pricing[enabled]': 'false',
			'locale': 'pt-BR',
			'success_url': returnUrl('success', plugin),
			'cancel_url': returnUrl('cancelled', plugin),
			...params,
		})
		return url
	}

	/** The signature covers `<t>.<body>`. The header has more than one `v1` while the secret is being changed. */
	private checkSignature(body: Buffer, header: string) {
		const parts = header.split(',').map(part => part.split('=', 2))
		const time = parts.find(([key]) => key === 't')?.[1]
		const expected = Buffer.from(createHmac('sha256', this.account.webhookSecret).update(`${time}.`).update(body).digest('hex'))
		const isSigned = parts.some(([key, value = '']) => {
			const received = Buffer.from(value)
			return key === 'v1' && received.length === expected.length && timingSafeEqual(received, expected)
		})
		if (!isSigned || Date.now() / 1000 - Number(time) > TOLERANCE_SECONDS) {
			throw new TRPCError({ code: 'BAD_REQUEST', message: 'A assinatura da notificação não é válida.' })
		}
	}

	private async request<Output>(method: 'GET' | 'POST' | 'DELETE', path: string, schema: z.ZodType<Output>, params: Record<string, string> = {}) {
		const address = new URL(path, this.account.url ?? API_URL)
		const content = new URLSearchParams(params)
		if (method === 'GET') address.search = content.toString()
		const response = await fetch(address, {
			method,
			headers: {
				'authorization': `Bearer ${this.account.secretKey}`,
				'stripe-version': API_VERSION,
			},
			body: method === 'POST' ? content : undefined,
			signal: AbortSignal.timeout(REQUEST_LIMIT_MS),
		})
		if (response.ok) return schema.parse(await response.json())
		// A failure before the API answers with a page, and not with JSON.
		const { data } = failure.safeParse(await response.json().catch(() => null))
		throw new StripeError(response.status, data?.error.code ?? data?.error.type ?? 'no code', `${method} ${path}`)
	}
}

/** Undefined when the service is not offered. */
export const stripe = config.stripe && new Stripe(config.stripe)
