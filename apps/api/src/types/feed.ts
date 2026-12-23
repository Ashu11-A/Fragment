import type { z } from 'zod'
import type { activityEvent, consoleEvent, watchEvent } from '../schemas/feed'
import type { InstanceLog } from './gateway'

/** Last lines of a bot and how many it wrote since the API started. */
export interface ConsoleHistory {
	total: number
	lines: InstanceLog['lines']
}

interface FeedData {
	watch: z.input<typeof watchEvent>
	console: z.input<typeof consoleEvent>
	activity: z.input<typeof activityEvent>
}

/** Pairs of id and content. The browser sends the last id back when it reconnects. */
export type FeedEvents<Name extends keyof FeedData> = AsyncGenerator<[id: string, data: FeedData[Name]], void>
