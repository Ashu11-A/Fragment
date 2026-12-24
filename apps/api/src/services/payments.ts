import { config } from '../config'
import type { Payment } from '../types/billing'

export function readStatus({ state, amount, refunded }: Payment) {
	return refunded >= amount ? 'refunded' : state
}

/** The money went back to the buyer, by a full refund or by a chargeback. */
export function isReturned(payment: Payment) {
	return ['refunded', 'disputed'].includes(readStatus(payment))
}

/** Where the browser goes after a checkout, with the key of the plugin that was for sale. It never changes a state. */
export function returnUrl(checkout: 'success' | 'cancelled', plugin?: string) {
	// In quotes, because the router of the dashboard reads a key such as `1e5` as a number.
	const query = new URLSearchParams({ checkout, ...plugin && { plugin: JSON.stringify(plugin) } })
	return new URL(`/billing?${query}`, config.publicUrl).href
}
