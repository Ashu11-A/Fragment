import { api, type Outputs } from '../../shared/api'
import { useLive } from '../../shared/useLive'

type EventOf<Route extends 'watch' | 'activity' | 'console'> = Outputs['bots'][Route] extends AsyncIterable<{ data: infer Data }> ? Data : never
type Watch = EventOf<'watch'>
type Records = EventOf<'activity'>
type Lines = EventOf<'console'>

/** `number` tells apart lines with the same text, and stays the same when the oldest ones leave. */
export type ConsoleLine = Lines[number] & { number: number }

export const ACTIVITY_LIMIT = 500
const CONSOLE_LIMIT = 6_000

/** State, CPU and memory. Each event has all of them. */
export function useBotState(id: number) {
	return useLive(() => api.bots.watch.subscriptionOptions({ id }), (_: Watch | undefined, event: Watch) => event)
}

/** The latest records, oldest first. */
export function useBotActivity(id: number) {
	return useLive(
		lastEventId => api.bots.activity.subscriptionOptions({ id, lastEventId }),
		(records: Records | undefined, event: Records) => [...records ?? [], ...event].slice(-ACTIVITY_LIMIT),
	)
}

export function useBotConsole(id: number) {
	return useLive(
		lastEventId => api.bots.console.subscriptionOptions({ id, lastEventId }),
		(lines: ConsoleLine[] | undefined, event: Lines) => {
			const first = (lines?.at(-1)?.number ?? 0) + 1
			return [...lines ?? [], ...event.map((line, index) => ({ ...line, number: first + index }))].slice(-CONSOLE_LIMIT)
		},
	)
}
