import { useMutation, useQuery } from '@tanstack/react-query'
import { api, pollInterval, queryClient, type Outputs } from '../../shared/api'

export type Submission = Outputs['submissions']['list'][number]

export function useSubmissions() {
	return useQuery(api.submissions.list.queryOptions(undefined, { refetchInterval: pollInterval }))
}

export function useApproval() {
	return useMutation(api.submissions.approve.mutationOptions({ onSuccess: refresh }))
}

export function useRefusal() {
	return useMutation(api.submissions.refuse.mutationOptions({ onSuccess: refresh }))
}

/** The store and the publishing area change too. */
const refresh = () => Promise.all([
	queryClient.invalidateQueries(api.submissions.pathFilter()),
	queryClient.invalidateQueries(api.plugins.pathFilter()),
])
