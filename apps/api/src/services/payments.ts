import { config } from '../config'
import type { Payment } from '../types/billing'

export function readStatus({ state, amount, refunded }: Payment) {
	return refunded >= amount ? 'refunded' : state
}

/** The money went back to the buyer, by a full refund or by a chargeback. */
export function isReturned(payment: Payment) {
	return ['refunded', 'disputed'].includes(readStatus(payment))
}

/** Where the browser goes after a checkout. It never changes a state. */
export function returnUrl(checkout: 'success' | 'cancelled') {
	return new URL(`/billing?checkout=${checkout}`, config.publicUrl).href
}
