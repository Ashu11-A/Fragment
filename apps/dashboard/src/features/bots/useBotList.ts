import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { api, pollInterval, queryClient } from '../../shared/api'

/** Asks again from time to time: a subscription for each bot would take every connection of the browser. */
export function useBotList() {
	return useQuery(api.bots.list.queryOptions(undefined, { refetchInterval: pollInterval }))
}

/** Choices and use of memory of who is signed in, for a new bot. Null when the plan has a fixed memory. */
export function useMemory() {
	return useQuery(api.billing.memory.queryOptions())
}

export function useBotCreation() {
	const navigate = useNavigate()
	return useMutation(api.bots.create.mutationOptions({
		onSuccess: async ({ id }) => {
			await Promise.all([
				queryClient.invalidateQueries(api.bots.list.queryFilter()),
				queryClient.invalidateQueries(api.billing.memory.queryFilter()),
			])
			await navigate({ to: '/bots/$botId', params: { botId: id } })
		},
	}))
}

export function useBotDeletion() {
	const navigate = useNavigate()
	return useMutation(api.bots.delete.mutationOptions({
		onSuccess: async (_, { id }) => {
			// The list opens with what is in the cache, before its next answer.
			queryClient.setQueryData(api.bots.list.queryKey(), bots => bots?.filter(bot => bot.id !== id))
			await queryClient.invalidateQueries(api.billing.memory.queryFilter())
			await navigate({ to: '/bots' })
		},
	}))
}
