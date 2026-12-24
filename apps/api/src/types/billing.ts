import type { IncomingHttpHeaders } from 'node:http'

/** Every charge is in real. The browser never chooses the currency. */
export const CURRENCY = 'BRL'

export type PaymentService = 'stripe' | 'mercadopago'

export type SubscriptionStatus =
	/** The checkout was opened and not paid. */
	| 'pending'
	| 'active'
	/** The renewal failed. The plan stays until the end of the tolerance. */
	| 'late'
	| 'ended'

/** Only `paid` gives the right to the plugin and enters the balance of the creator. */
export type PurchaseStatus =
	| 'pending'
	| 'paid'
	/** The checkout failed or expired, and another one may be opened. */
	| 'failed'
	| 'refunded'
	| 'disputed'
	/** Paid when the account already had the plugin: the money goes back to the buyer. */
	| 'duplicate'

/** A refund that the service has not confirmed. `waiting` means that it was refused, for example for lack of balance. */
export type RefundStatus = 'requested' | 'waiting'

export interface PlanCheckout {
	/** `Subscription.id`. It comes back in the notifications. */
	reference: number
	/** Name of the plan. */
	name: string
	/** Monthly, in cents. */
	price: number
	payerEmail: string | null
}

export interface PluginCheckout {
	/** `Purchase.id`. It comes back in the notifications. */
	reference: number
	/** Name of the plugin. */
	name: string
	/** In cents. */
	price: number
	/** Part of the platform, in cents. */
	fee: number
	/** Access token of the account that receives the sale. Null when the platform receives it. */
	sellerToken: string | null
}

export interface OpenSubscription {
	/** Address of the checkout. */
	url: string
	/** Null when the service only creates the subscription after the payment. */
	externalId: string | null
}

/** A payment as the service describes it now. */
export interface Payment {
	/** Null when the checkout ended before there was a payment. */
	externalId: string | null
	/** `disputed` covers a chargeback until it is decided in favour of the seller. A refund does not change the state. */
	state: 'pending' | 'paid' | 'failed' | 'disputed'
	/** In cents. */
	amount: number
	currency: string
	/** Part already returned to the buyer, in cents. */
	refunded: number
}

export interface PurchaseChange {
	about: 'purchase'
	/** `Purchase.id`. */
	reference: number
	payment: Payment
}

export interface SubscriptionChange {
	about: 'subscription'
	/** `Subscription.id`. */
	reference: number
	externalId: string
	/** The service will not charge again. */
	cancelled: boolean
	/** End of the last paid period. Null while nothing was paid. */
	paidUntil: Date | null
	/** Null when the notification is not about a charge. */
	payment: Payment | null
}

export interface PaymentNotification {
	/** Given by the service and the same in every delivery. */
	id: string
	/** Null when the system does not use this type of notification. */
	change: PurchaseChange | SubscriptionChange | null
}

export interface NotificationRequest {
	/** As it arrived, because the signature covers the exact bytes. */
	body: Buffer
	headers: IncomingHttpHeaders
	query: Record<string, string | undefined>
}

/** What each payment service does. The formats of a service stay in its own file, and only these shapes leave it. */
export interface PaymentGateway {
	/** Opens the monthly checkout of a plan. */
	subscribe(checkout: PlanCheckout): Promise<OpenSubscription>
	/** Opens the checkout of a plugin and returns its address. */
	sell(checkout: PluginCheckout): Promise<string>
	/** Stops the next charges of a subscription. The period already paid stays. */
	cancel(subscriptionId: string): Promise<void>
	/** Asks for the return of the whole payment. Returns why the service refused it, or null when it accepted. */
	refund(paymentId: string, sellerToken: string | null): Promise<string | null>
	/** Throws a `TRPCError` of a 4xx status when the signature is absent or wrong, and another error when the service does not answer. */
	readNotification(request: NotificationRequest): Promise<PaymentNotification>
}
