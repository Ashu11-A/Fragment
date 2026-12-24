import { useMutation, useQuery } from '@tanstack/react-query'
import { api, queryClient, type Outputs } from '../../shared/api'

export type Key = Outputs['keys']['list'][number]

export function useKeys() {
	return useQuery(api.keys.list.queryOptions())
}

export function useKeyCreation() {
	return useMutation(api.keys.create.mutationOptions({
		// Without waiting for the list, because the key has to appear even when the list fails.
		onSuccess: () => void queryClient.invalidateQueries(api.keys.list.queryFilter()),
	}))
}

export function useKeyRevocation() {
	return useMutation(api.keys.revoke.mutationOptions({
		onSuccess: (_, { id }) => {
			queryClient.setQueryData(api.keys.list.queryKey(), keys => keys?.filter(key => key.id !== id))
		},
	}))
}
