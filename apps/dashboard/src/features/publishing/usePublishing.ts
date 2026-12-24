import { useMutation, useQuery } from '@tanstack/react-query'
import { api, pollInterval, queryClient, Refusal, type Outputs } from '../../shared/api'

export type OwnPlugin = Outputs['plugins']['mine'][number]
export type Release = OwnPlugin['releases'][number]

/** Asks again from time to time, because the review happens in another account. */
export function useOwnPlugins() {
	return useQuery(api.plugins.mine.queryOptions(undefined, { refetchInterval: pollInterval }))
}

export function useSubmission() {
	return useMutation({ mutationFn: submit, onSuccess: refresh })
}

export function useWithdrawal() {
	return useMutation(api.plugins.withdraw.mutationOptions({ onSuccess: refresh }))
}

/** The store changes too: a withdrawn version leaves it. */
const refresh = () => queryClient.invalidateQueries(api.plugins.pathFilter())

/** Outside tRPC, because the CLI sends its files to the same address. */
async function submit(file: File) {
	const body = new FormData()
	body.set('file', file)
	const response = await fetch('/publish/plugins', { method: 'POST', body })
	const answer = await response.json() as { key: string, version: string, message: string }
	if (!response.ok) throw new Refusal(answer.message, response.status)
	return answer
}
