import { useMutation, useQuery } from '@tanstack/react-query'
import { api, pollInterval, queryClient, type Outputs } from '../../shared/api'

export type Runtime = Outputs['runtimes']['list'][number]
export type Rollout = NonNullable<Outputs['runtimes']['rollout']>

/** Asks again from time to time, because the CI registers the versions. */
export function useRuntimes() {
	return useQuery(api.runtimes.list.queryOptions(undefined, { refetchInterval: pollInterval }))
}

/** The last release in batches, or null before the first one. */
export function useRollout() {
	return useQuery(api.runtimes.rollout.queryOptions(undefined, { refetchInterval: pollInterval }))
}

export function usePromotion() {
	return useMutation(api.runtimes.promote.mutationOptions({
		onSuccess: () => queryClient.invalidateQueries(api.runtimes.pathFilter()),
	}))
}
