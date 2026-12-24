import { z } from 'zod'
import type { PaymentService, PurchaseStatus, SubscriptionStatus } from '../types/billing'

export const planId = z.enum(['free', 'pro', 'enterprise'])
export const paymentService = z.enum(['stripe', 'mercadopago'] satisfies PaymentService[])

/** Of an account. Null when its plan has a fixed memory. */
export const memoryOutput = z.object({
	/** The values a bot can have. */
	options: z.array(z.int()),
	/** By the bots switched on. */
	usedMb: z.int(),
	totalMb: z.int(),
}).nullable()

export const plansOutput = z.array(z.object({
	id: z.string().pipe(planId),
	name: z.string(),
	/** Monthly, in cents of real. Null while the price is not decided. */
	price: z.int().nullable(),
	/** Null is unlimited. */
	maxBots: z.int().nullable(),
	/** Free plugins in each bot. Null is unlimited. */
	maxPlugins: z.int().nullable(),
	/** Of each new bot, and the smallest choice. */
	memoryMb: z.int(),
	/** Largest choice for a bot. Null when the memory is fixed. */
	maxMemoryMb: z.int().nullable(),
	/** Over the bots switched on. Null without a total. */
	totalMemoryMb: z.int().nullable(),
	/** Of each bot. */
	cpu: z.int(),
}))

export const servicesOutput = z.array(paymentService)

export const subscribeInput = z.object({
	planId: planId.exclude(['free']),
	service: paymentService,
	/** Mercado Pago requires the one of the account that pays. Without it, the one of a login is used. */
	payerEmail: z.email('Informe um e-mail válido.').optional(),
})
export const buyInput = z.object({
	/** Key of the plugin. */
	key: z.string(),
	service: paymentService,
})
export const checkoutOutput = z.object({ url: z.string() })

/** Null when the account has no subscription. */
export const subscriptionOutput = z.object({
	planId: z.string().pipe(planId),
	service: paymentService,
	/** Monthly, in cents of real. */
	price: z.int(),
	/** `late` when the renewal failed. */
	status: z.enum(['pending', 'active', 'late', 'ended'] satisfies SubscriptionStatus[]),
	paidUntil: z.date().nullable(),
	/** When the renewal was cancelled. The plan stays until `paidUntil`. */
	cancelledAt: z.date().nullable(),
}).nullable()

/** A sale as the buyer, the creator and the administrators see it. The values are in cents. */
export const saleOutput = z.object({
	id: z.int(),
	/** Key of the plugin. */
	plugin: z.string(),
	service: paymentService,
	amount: z.int(),
	/** Part of the amount that went back to the buyer. */
	refunded: z.int(),
	/** `duplicate` when the account already had the plugin, and the money goes back. */
	status: z.enum(['pending', 'paid', 'failed', 'refunded', 'disputed', 'duplicate'] satisfies PurchaseStatus[]),
	paidAt: z.date().nullable(),
})

export const purchasesOutput = z.array(saleOutput)

export const salesOutput = z.object({
	/** What the next payout pays, in cents. Below 0 when the refunds after a payout are more than the new sales. */
	balance: z.int(),
	sales: z.array(saleOutput.extend({
		/** Part of the platform. */
		fee: z.int(),
		/** Part of the creator, before any refund. */
		share: z.int(),
		/** The service still takes its own fee from `share`, as Mercado Pago does. */
		serviceFeeDeducted: z.boolean(),
	})),
})

export const payoutsOutput = z.array(z.object({
	id: z.int(),
	/** In cents. */
	amount: z.int(),
	createdAt: z.date(),
}))

/** The Mercado Pago account that receives the sales. Null when the creator never connected one or disconnected the last one. */
export const connectionOutput = z.object({
	/** Mercado Pago refused the renewal, and the creator has to connect again. */
	lost: z.boolean(),
	connectedAt: z.date(),
}).nullable()
