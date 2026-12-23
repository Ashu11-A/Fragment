import type { FastifyBaseLogger } from 'fastify'
import { LessThan } from 'typeorm'
import { Activity } from '../database/entity/Activity'

const HOUR_MS = 60 * 60 * 1000
const RETENTION_MS = 30 * 24 * HOUR_MS

/** Deletes the old activities now and every hour. */
export function startCleanup(log: FastifyBaseLogger) {
	const clean = () => void deleteActivities().catch(error => log.error(error))
	clean()
	setInterval(clean, HOUR_MS)
}

async function deleteActivities() {
	await Activity.delete({ at: LessThan(new Date(Date.now() - RETENTION_MS)) })
}
