import type { CronData } from './types/event'

export class Cron<Metadata = unknown> {
	constructor(readonly data: CronData<Metadata>) {}
}
