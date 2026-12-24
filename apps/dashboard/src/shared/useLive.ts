import { hashKey, skipToken, useQuery, type QueryKey } from '@tanstack/react-query'
import { useEffect, useReducer, useState, useSyncExternalStore } from 'react'
import { api, queryClient } from './api'

/** The API gives each event the id used to continue from it. */
interface Tracked<Data> {
	id: string
	data: Data
}

/** What `api.<route>.subscriptionOptions()` returns, as far as it matters here. */
interface Subscription<Event> {
	queryKey: QueryKey
	subscribe: (callbacks: {
		onData?: (event: Tracked<Event>) => void
		onError?: (error: unknown) => void
		onConnectionStateChange?: (state: { state: string, error: unknown }) => void
	}) => { unsubscribe: () => void }
}

const watchTab = (onChange: () => void) => {
	document.addEventListener('visibilitychange', onChange)
	return () => document.removeEventListener('visibilitychange', onChange)
}

/**
 * The only way to open a subscription. It is open while the screen is mounted and its tab is visible,
 * because HTTP/1.1 has only 6 connections for each address. What arrives stays in the query cache, and
 * the next opening continues after the last event in it.
 *
 * With an `error` and no `data`, nothing arrived yet; with both, the browser is reconnecting, or gave up until `retry`.
 * With `isOpen` and no `data`, the API has nothing to send.
 */
export function useLive<Event, Data>(open: (lastEventId?: string) => Subscription<Event>, merge: (current: Data | undefined, event: Event) => Data) {
	const isVisible = useSyncExternalStore(watchTab, () => document.visibilityState === 'visible')
	const [attempt, retry] = useReducer((count: number) => count + 1, 0)
	const [error, setError] = useState<unknown>(null)
	const [isOpen, setOpen] = useState(false)
	const { queryKey } = open()

	useEffect(() => {
		if (!isVisible) return
		const last = queryClient.getQueryData<Tracked<Data>>(queryKey)
		const subscription = open(last?.id).subscribe({
			onData: ({ id, data }) => {
				queryClient.setQueryData<Tracked<Data>>(queryKey, current => ({ id, data: merge(current?.data, data) }))
			},
			onConnectionStateChange: ({ state, error: failure }) => {
				setError(failure)
				if (state === 'pending') setOpen(true)
			},
			onError: refusal => {
				setError(refusal)
				// The browser hides why the connection was refused. This call finds out whether the session ended.
				void queryClient.invalidateQueries(api.auth.current.queryFilter())
			},
		})
		return () => subscription.unsubscribe()
	}, [hashKey(queryKey), isVisible, attempt])

	const { data: last } = useQuery<Tracked<Data>>({ queryKey, queryFn: skipToken })
	return { data: last?.data, isOpen, error, retry }
}
