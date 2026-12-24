import { useMutation, useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { api, queryClient } from '../../shared/api'

/** For the screens below the session route, which already has the account. */
export function useAccount() {
	return useSuspenseQuery(api.auth.current.queryOptions()).data
}

export function useLicenseAcceptance() {
	const navigate = useNavigate()
	return useMutation(api.auth.acceptLicense.mutationOptions({
		onSuccess: async () => {
			await queryClient.invalidateQueries(api.auth.current.queryFilter())
			await navigate({ to: '/bots' })
		},
	}))
}

export function useUnlinking() {
	return useMutation(api.auth.unlink.mutationOptions({
		onSuccess: (_, { service }) => {
			queryClient.setQueryData(api.auth.current.queryKey(), account => account && {
				...account,
				identities: account.identities.filter(identity => identity.service !== service),
			})
		},
	}))
}

export function usePlans() {
	return useQuery(api.billing.plans.queryOptions())
}
