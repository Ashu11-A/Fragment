import { tracked } from '@trpc/server'
import { z } from 'zod'
import type { ActivityLevel } from '../types/bot'
import { botOutput } from './bot'

export const consoleInput = z.object({ lastEventId: z.string().nullish() })
/** The id of the last record received. Without one, everything saved is sent. */
export const activityInput = z.object({ lastEventId: z.coerce.number<string | null | undefined>().int().default(0) })

export const watchEvent = botOutput.pick({ status: true, statusReason: true, online: true }).extend({
	/** Null while the container does not run, and until its first report. */
	cpuPercent: z.number().nullable(),
	memoryMb: z.number().nullable(),
})

export const consoleEvent = z.array(z.object({
	at: z.iso.datetime(),
	stream: z.enum(['stdout', 'stderr']),
	text: z.string(),
}))

export const activityEvent = z.array(z.object({
	id: z.int(),
	at: z.date(),
	level: z.enum(['info', 'warn', 'error']) satisfies z.ZodType<ActivityLevel>,
	/** Null when it comes from the bot itself. */
	plugin: z.string().nullable(),
	message: z.string(),
}))

/** Output of a subscription: checks each event and gives it the id used to continue after a reconnection. */
export function eventsOf<Data extends z.ZodType>(data: Data) {
	return z.custom<AsyncIterable<[id: string, data: z.input<Data>]>>().transform(async function* (events) {
		for await (const [id, content] of events) yield tracked(id, data.parse(content))
	})
}
