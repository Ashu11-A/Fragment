import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { api, queryClient, type Outputs } from '../../shared/api'

export type User = Outputs['admin']['users']['users'][number]

/** What the address of the screen keeps. */
export interface UserSearch {
	/** Part of the name or of an e-mail. */
	search?: string
	/** From 1. */
	page?: number
}

/** The previous answer stays while the next one loads, so the page buttons do not leave the screen. */
export function useUserList(search: UserSearch) {
	return useQuery(api.admin.users.queryOptions(search, { placeholderData: keepPreviousData }))
}

export function usePlanChange() {
	return useMutation(api.admin.changePlan.mutationOptions({
		onSuccess: () => Promise.all([
			queryClient.invalidateQueries(api.admin.users.queryFilter()),
			// The administrator can change their own plan.
			queryClient.invalidateQueries(api.auth.current.queryFilter()),
		]),
	}))
}
