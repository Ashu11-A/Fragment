import { z } from 'zod'
import type { RefundStatus } from '../types/billing'
import { accountOutput } from './account'
import { planId, saleOutput } from './billing'

export const changePlanInput = z.object({ userId: z.int(), planId })

export const usersInput = z.object({
	/** Part of the name or of an e-mail. */
	search: z.string().trim().max(320, 'Use no máximo 320 caracteres na busca.').default(''),
	page: z.int().min(1).default(1),
})

export const usersOutput = z.object({
	users: z.array(accountOutput.pick({ id: true, name: true, planId: true, identities: true })),
	/** Of the whole search, not only of this page. */
	total: z.int(),
	pageSize: z.int(),
})

const person = z.object({ id: z.int(), name: z.string() })

export const refundInput = z.object({ purchaseId: z.int() })
export const refundOutput = z.object({
	/** `requested` until the service confirms it, and `waiting` when the service refused it. */
	refundStatus: z.enum(['requested', 'waiting'] satisfies RefundStatus[]),
	/** Why the service refused it. */
	refundReason: z.string().nullable(),
})

export const salesInput = usersInput.pick({ page: true })
export const salesOutput = z.object({
	sales: z.array(saleOutput.extend({
		creator: person,
		buyer: person,
		/** Part of the platform. */
		fee: z.int(),
		/** Part of the creator, before any refund. */
		share: z.int(),
		/** Null when no refund is open. */
		refundStatus: refundOutput.shape.refundStatus.nullable(),
		refundReason: refundOutput.shape.refundReason,
	})),
	/** Of every page. */
	total: z.int(),
	pageSize: z.int(),
})

export const balancesOutput = z.array(z.object({
	creator: person,
	/** In cents. Below 0 when the refunds after a payout are more than the new sales. */
	balance: z.int(),
}))

export const payoutsOutput = z.array(z.object({
	id: z.int(),
	creator: person,
	/** In cents. */
	amount: z.int(),
	/** Who registered it. */
	admin: person,
	createdAt: z.date(),
}))

export const registerPayoutInput = z.object({
	/** The creator. */
	userId: z.int(),
	/** The balance that the administrator saw, in cents. */
	amount: z.int().positive('Só um saldo acima de zero pode ser pago.'),
})
