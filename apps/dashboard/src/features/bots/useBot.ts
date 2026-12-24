import { useMutation, useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { api, client, pollInterval, queryClient } from '../../shared/api'

/** For the frame of the screens of a bot. Asks again from time to time, because the bot can also change in another tab. */
export function useBotLoading(id: number) {
	return useQuery(api.bots.get.queryOptions({ id }, { refetchInterval: pollInterval }))
}

/** For the screens inside the frame, which already has the bot. */
export function useBot(id: number) {
	return useSuspenseQuery(api.bots.get.queryOptions({ id })).data
}

/** One call for each action, the restart included: closing the tab cannot leave it halfway. */
export function useBotPower(id: number) {
	return useMutation({
		mutationFn: (action: 'start' | 'stop' | 'restart') => client.bots[action].mutate({ id }),
		onSuccess: () => refresh(id),
	})
}

export function useBotLanguage(id: number) {
	return useMutation(api.bots.setLanguage.mutationOptions({ onSuccess: () => refresh(id) }))
}

export function useBotMemory(id: number) {
	return useMutation(api.bots.setMemory.mutationOptions({ onSuccess: () => refresh(id) }))
}

/** Creates the variable or replaces its value. */
export function useBotVariable(id: number) {
	return useMutation(api.bots.setVariable.mutationOptions({ onSuccess: () => refresh(id) }))
}

/** After any change in the bot. */
export const refresh = (id: number) => Promise.all([
	queryClient.invalidateQueries(api.bots.get.queryFilter({ id })),
	queryClient.invalidateQueries(api.bots.list.queryFilter()),
	queryClient.invalidateQueries(api.billing.memory.queryFilter()),
])
