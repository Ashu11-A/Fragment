import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { TRPCError } from '@trpc/server'
import { z } from 'zod'
import { config } from '../config'
import { Connection } from '../database/entity/billing/Connection'
import { CURRENCY } from '../types/billing'
import type { NotificationRequest, OpenSubscription, Payment, PaymentGateway, PaymentNotification, PlanCheckout, PluginCheckout, PurchaseChange, SubscriptionChange } from '../types/billing'
import type { MercadoPagoAccount } from '../types/config'
import { returnUrl } from './payments'
import { vault } from './vault'

const API_URL = 'https://api.mercadopago.com'
const AUTH_URL = 'https://auth.mercadopago.com/authorization'
const REQUEST_LIMIT_MS = 10_000
const REASON_LENGTH = 60

/** The other states are still waiting. A mediation holds the money, like a chargeback. */
const paymentStates: Record<string, Payment['state']> = {
	approved: 'paid',
	refunded: 'paid',
	in_mediation: 'disputed',
	charged_back: 'disputed',
	rejected: 'failed',
	cancelled: 'failed',
}

/** The documentation shows the same identifiers as text and as number. */
const identifier = z.union([z.string(), z.number()]).transform(String)
/** Mercado Pago uses reais, and the rest of the system uses cents. */
const cents = z.coerce.number().transform(value => Math.round(value * 100))
const toReais = (value: number) => value / 100

const checkoutPage = z.object({ init_point: z.string() })
const payment = z.object({
	id: identifier,
	status: z.string(),
	external_reference: identifier.nullish(),
	collector_id: identifier,
	currency_id: z.string(),
	transaction_amount: cents,
	transaction_amount_refunded: cents.default(0),
})
const preapproval = z.object({
	id: z.string(),
	status: z.string(),
	external_reference: identifier.nullish(),
	summarized: z.object({ last_charged_date: z.coerce.date().nullish() }).nullish(),
})
const charge = z.object({
	preapproval_id: z.string(),
	debit_date: z.coerce.date(),
	payment: z.object({ id: identifier.nullish() }).nullish(),
})
const chargeback = z.object({ payments: z.array(identifier) })
/** `true` is a decision in favour of the seller, and null is no decision yet. */
const decisions = z.object({ results: z.array(z.object({ coverage_applied: z.boolean().nullish() })) })
const sellerTokens = z.object({
	user_id: identifier,
	access_token: z.string(),
	refresh_token: z.string(),
	expires_in: z.number(),
}).transform(tokens => ({
	externalId: tokens.user_id,
	accessToken: tokens.access_token,
	refreshToken: tokens.refresh_token,
	expiresAt: new Date(Date.now() + tokens.expires_in * 1000),
}))
const notification = z.object({
	id: identifier,
	type: z.string(),
	user_id: identifier.optional(),
	data: z.object({ id: identifier.optional() }).optional(),
})

interface RequestOptions {
	/** Null in the requests that carry the credentials of the application. The default is the token of the platform. */
	token?: string | null
	body?: object
	headers?: Record<string, string>
}

/** An answer that is not a success. `answer` stays out of the message, because it can have data of the buyer. */
class MercadoPagoError extends Error {
	constructor(readonly status: number, readonly answer: string, request: string) {
		super(`Mercado Pago answered ${status} to ${request}`)
	}

	/** The request itself was refused, and repeating it would not help. */
	get isRefusal() {
		return this.status >= 400 && this.status < 500 && this.status !== 429
	}
}

/** The formats of Mercado Pago. The platform receives the subscriptions, and each creator receives the own sales. */
class MercadoPago implements PaymentGateway {
	constructor(private readonly account: MercadoPagoAccount) {}

	async subscribe({ reference, name, price, payerEmail }: PlanCheckout): Promise<OpenSubscription> {
		if (!payerEmail) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Informe o e-mail da sua conta do Mercado Pago.' })
		const { id, init_point: url } = await this.request('POST', '/preapproval', checkoutPage.extend({ id: z.string() }), {
			body: {
				reason: `Fragment ${name}`.slice(0, REASON_LENGTH),
				external_reference: `subscription-${reference}`,
				payer_email: payerEmail,
				auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: toReais(price), currency_id: CURRENCY },
				back_url: returnUrl('success'),
				status: 'pending',
			},
		})
		return { url, externalId: id }
	}

	async sell({ reference, name, price, fee, sellerToken }: PluginCheckout) {
		// With the token of the platform, the creator would not receive the sale.
		if (!sellerToken) throw new Error('A sale through Mercado Pago needs the token of the creator')
		const { init_point: url } = await this.request('POST', '/checkout/preferences', checkoutPage, {
			token: sellerToken,
			body: {
				items: [{ title: name, quantity: 1, unit_price: toReais(price), currency_id: CURRENCY }],
				marketplace_fee: toReais(fee),
				external_reference: `purchase-${reference}`,
				// Pix. The documentation of the split refuses transfers from other institutions.
				payment_methods: { excluded_payment_types: [{ id: 'bank_transfer' }] },
				back_urls: { success: returnUrl('success', name), pending: returnUrl('success', name), failure: returnUrl('cancelled', name) },
				auto_return: 'approved',
				notification_url: new URL('/notifications/mercadopago', config.publicUrl).href,
			},
		})
		return url
	}

	async cancel(subscriptionId: string) {
		const path = `/preapproval/${subscriptionId}`
		// Mercado Pago also cancels by itself, and the state cannot be changed again.
		const { status } = await this.request('GET', path, preapproval)
		if (status !== 'cancelled') await this.request('PUT', path, z.unknown(), { body: { status: 'cancelled' } })
	}

	async refund(paymentId: string, sellerToken: string | null) {
		try {
			const { status } = await this.request('POST', `/v1/payments/${paymentId}/refunds`, z.object({ status: z.string() }), {
				token: sellerToken ?? undefined,
				// A new key each time: after a refusal, the same one could bring the same answer. A payment is not refunded twice.
				headers: { 'x-idempotency-key': randomUUID() },
				body: {},
			})
			return status === 'rejected' || status === 'cancelled' ? `O Mercado Pago recusou o reembolso (${status}).` : null
		} catch (error) {
			if (!(error instanceof MercadoPagoError) || !error.isRefusal) throw error
			// The documentation describes this refusal without giving its code, so only the text tells it apart.
			return /sufficient|not enough|balance/i.test(error.answer)
				? 'O criador não tem saldo suficiente no Mercado Pago para o reembolso.'
				: `O Mercado Pago recusou o reembolso (erro ${error.status}).`
		}
	}

	async readNotification({ body, headers, query }: NotificationRequest): Promise<PaymentNotification> {
		this.checkSignature(headers, query)
		const { id, type, user_id: userId, data } = notification.parse(JSON.parse(body.toString('utf8')))
		// The one of the address is signed, and a long number would lose digits in the body.
		const subjectId = encodeURIComponent(query['data.id'] ?? String(data?.id))
		return { id, change: await this.readChange(type, subjectId, String(userId)) }
	}

	/** Address where the creator authorizes the connection. */
	authorize(state: string) {
		const address = new URL(this.account.authUrl ?? AUTH_URL)
		address.search = new URLSearchParams({
			client_id: this.account.clientId,
			response_type: 'code',
			platform_id: 'mp',
			state,
			redirect_uri: this.callback(),
		}).toString()
		return address.href
	}

	/** Exchanges the code of the authorization for the tokens of the account of the creator. */
	exchange(code: string) {
		return this.requestTokens({ grant_type: 'authorization_code', code, redirect_uri: this.callback() })
	}

	/** Returns two new tokens, or null when Mercado Pago does not accept the connection any more. */
	async renew(refreshToken: string) {
		try {
			return await this.requestTokens({ grant_type: 'refresh_token', refresh_token: refreshToken })
		} catch (error) {
			// `invalid_client` is about the credentials of the platform, and not about the connection.
			if (error instanceof MercadoPagoError && error.isRefusal && !error.answer.includes('invalid_client')) return null
			throw error
		}
	}

	/** Uses only the ids of the notification and reads the rest in Mercado Pago. */
	private async readChange(type: string, id: string, userId: string): Promise<PurchaseChange | SubscriptionChange | null> {
		switch (type) {
			case 'payment':
				return this.readPayment(id, await this.findToken(userId))
			case 'topic_chargebacks_wh': {
				const token = await this.findToken(userId)
				const { payments: [paymentId] } = await this.request('GET', `/v1/chargebacks/${id}`, chargeback, { token, headers: { 'x-caller-id': userId } })
				return paymentId ? this.readPayment(paymentId, token) : null
			}
			case 'subscription_authorized_payment':
				return this.readCharge(await this.request('GET', `/authorized_payments/${id}`, charge))
			case 'subscription_preapproval':
				return this.readSubscription(id)
			default:
				return null
		}
	}

	/** A sale has the reference in the payment, and a subscription is found through its charge. */
	private async readPayment(id: string, token: string) {
		const data = await this.request('GET', `/v1/payments/${id}`, payment, { token })
		const reference = readReference('purchase', data.external_reference)
		if (reference) return { about: 'purchase' as const, reference, payment: await this.describe(data, token) }

		const { results: [origin] } = await this.request('GET', `/authorized_payments/search?payment_id=${id}`, z.object({ results: z.array(charge) }))
		return origin ? this.readCharge(origin) : null
	}

	/** The charge says `processed` also when every attempt failed, so the state comes from its payment. */
	private async readCharge({ preapproval_id: subscriptionId, debit_date: debitedAt, payment: attempt }: z.infer<typeof charge>) {
		if (!attempt?.id) return this.readSubscription(subscriptionId)
		const token = this.account.accessToken
		const data = await this.request('GET', `/v1/payments/${attempt.id}`, payment, { token })
		return this.readSubscription(subscriptionId, await this.describe(data, token), debitedAt)
	}

	private async readSubscription(id: string, payment: Payment | null = null, debitedAt?: Date): Promise<SubscriptionChange | null> {
		const { status, external_reference: value, summarized } = await this.request('GET', `/preapproval/${id}`, preapproval)
		const reference = readReference('subscription', value)
		if (!reference) return null
		// `next_payment_date` does not serve: it is the next attempt, whether or not the last one was paid.
		const paidDates = [summarized?.last_charged_date, payment?.state === 'paid' ? debitedAt : null].filter(date => !!date)
		return {
			about: 'subscription',
			reference,
			externalId: id,
			cancelled: status === 'cancelled',
			paidUntil: paidDates.length ? addMonth(new Date(Math.max(...paidDates.map(Number)))) : null,
			payment,
		}
	}

	private async describe(data: z.infer<typeof payment>, token: string): Promise<Payment> {
		const state = paymentStates[data.status] ?? 'pending'
		return {
			externalId: data.id,
			state: data.status === 'charged_back' && await this.isDisputeWon(data, token) ? 'paid' : state,
			amount: data.transaction_amount,
			currency: data.currency_id,
			refunded: data.status === 'refunded' ? data.transaction_amount : data.transaction_amount_refunded,
		}
	}

	/** The payment does not say who won the chargeback. */
	private async isDisputeWon({ id, collector_id: collectorId }: z.infer<typeof payment>, token: string) {
		const { results } = await this.request('GET', `/v1/chargebacks/search?payment_id=${id}`, decisions, { token, headers: { 'x-caller-id': collectorId } })
		return results.length > 0 && results.every(({ coverage_applied: isCovered }) => isCovered)
	}

	/** Token of the account that received the payment: of a creator, or of the platform. */
	private async findToken(userId: string) {
		const connection = await Connection.findOne({ where: { externalId: userId }, order: { lost: 'ASC', connectedAt: 'DESC' } })
		return connection ? vault.decrypt(connection.accessToken) : this.account.accessToken
	}

	/** The signature covers `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`, without the parts that did not come. */
	private checkSignature(headers: NotificationRequest['headers'], query: NotificationRequest['query']) {
		const { ts, v1 = '' } = Object.fromEntries(String(headers['x-signature']).split(',').map(part => part.trim().split('=', 2))) as Record<string, string | undefined>
		const manifest = [['id', query['data.id']?.toLowerCase()], ['request-id', headers['x-request-id']], ['ts', ts]]
			.filter(([, value]) => value)
			.map(([name, value]) => `${name}:${value};`)
			.join('')
		const expected = Buffer.from(createHmac('sha256', this.account.webhookSecret).update(manifest).digest('hex'))
		const received = Buffer.from(v1)
		if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
			throw new TRPCError({ code: 'BAD_REQUEST', message: 'A assinatura da notificação não é válida.' })
		}
	}

	private callback() {
		return new URL('/auth/mercadopago/callback', config.publicUrl).href
	}

	private requestTokens(grant: Record<string, string>) {
		const { clientId, clientSecret } = this.account
		return this.request('POST', '/oauth/token', sellerTokens, { token: null, body: { client_id: clientId, client_secret: clientSecret, ...grant } })
	}

	private async request<Output>(method: 'GET' | 'POST' | 'PUT', path: string, schema: z.ZodType<Output>, { token = this.account.accessToken, body, headers }: RequestOptions = {}) {
		const response = await fetch(new URL(path, this.account.url ?? API_URL), {
			method,
			headers: {
				...token && { authorization: `Bearer ${token}` },
				...body && { 'content-type': 'application/json' },
				...headers,
			},
			body: body && JSON.stringify(body),
			signal: AbortSignal.timeout(REQUEST_LIMIT_MS),
		})
		if (!response.ok) throw new MercadoPagoError(response.status, await response.text(), `${method} ${path}`)
		return schema.parse(await response.json())
	}
}

/** Id in a reference written here. Other sales of the same account have other references. */
function readReference(about: 'purchase' | 'subscription', value: string | null | undefined) {
	const [kind, id] = value?.split('-') ?? []
	return kind === about ? Number(id) : null
}

/** The same day of the next month, or the last day of a shorter one. */
function addMonth(date: Date) {
	const end = new Date(date)
	end.setUTCMonth(end.getUTCMonth() + 1)
	if (end.getUTCDate() !== date.getUTCDate()) end.setUTCDate(0)
	return end
}

/** Undefined when the service is not offered. */
export const mercadopago = config.mercadopago && new MercadoPago(config.mercadopago)
