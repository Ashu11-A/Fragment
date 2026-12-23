import type { CronData } from '@fragment/plugin-sdk'
import { Cron } from 'croner'

/** The crons of one plugin. They are created paused, because the bot is not connected yet. */
export class Scheduler {
	private readonly jobs: Cron[] = []

	/** Throws when the expression is invalid. `protect` skips an execution while the previous one is running. */
	add(cron: CronData, run: () => Promise<void>) {
		this.jobs.push(new Cron(cron.cron, { paused: true, protect: true, maxRuns: cron.once ? 1 : undefined }, run))
	}

	start() {
		for (const job of this.jobs) job.resume()
	}

	stop() {
		for (const job of this.jobs) job.stop()
	}
}
