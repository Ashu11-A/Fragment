import { useMutation, useQuery } from '@tanstack/react-query'
import { api, pollInterval, queryClient, type Outputs } from '../../shared/api'

export type Runtime = Outputs['runtimes']['list'][number]

/** Asks again from time to time, because the CI registers the versions. */
export function useRuntimes() {
	return useQuery(api.runtimes.list.queryOptions(undefined, { refetchInterval: pollInterval }))
}

export function usePromotion() {
	return useMutation(api.runtimes.promote.mutationOptions({
		onSuccess: () => queryClient.invalidateQueries(api.runtimes.list.queryFilter()),
	}))
}
