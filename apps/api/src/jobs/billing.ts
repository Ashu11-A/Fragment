import type { FastifyBaseLogger } from 'fastify'
import { billing } from '../services/billing'
import { sellers } from '../services/sellers'

const HOUR_MS = 60 * 60 * 1000

/** Ends the expired subscriptions and renews the tokens of the creators, now and every hour. */
export function startBilling(log: FastifyBaseLogger) {
	const run = () => {
		void billing.endExpired(log).catch(error => log.error(error))
		void sellers?.renew(log).catch(error => log.error(error))
	}
	run()
	setInterval(run, HOUR_MS)
}
