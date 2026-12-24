import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { api, queryClient, type Outputs } from '../../shared/api'

export type Plan = Outputs['billing']['plans'][number]
export type Subscription = NonNullable<Outputs['billing']['subscription']>

const CONFIRMATION_INTERVAL_MS = 3_000

export function usePlans() {
	return useQuery(api.billing.plans.queryOptions())
}

export function useSubscription() {
	return useQuery(api.billing.subscription.queryOptions())
}

export function usePaymentServices() {
	return useQuery(api.billing.services.queryOptions())
}

export function usePurchases() {
	return useQuery(api.billing.purchases.queryOptions())
}

/** The payment happens in the page of the service. */
export function useSubscribing() {
	return useMutation(api.billing.subscribe.mutationOptions({
		onSuccess: ({ url }) => window.location.assign(url),
	}))
}

export function useCancellation() {
	return useMutation(api.billing.cancel.mutationOptions({
		onSuccess: () => queryClient.invalidateQueries(api.billing.subscription.queryFilter()),
	}))
}

/** Asks until the API confirms. Before the first answer it does not repeat, as in `pollInterval`, but here a null answer also counts. */
const askUntil = <Data>(isConfirmed: (data: Data) => boolean) => ({ state: { data } }: { state: { data: Data | undefined } }) =>
	data === undefined || isConfirmed(data) ? false : CONFIRMATION_INTERVAL_MS

/** Whether the API confirmed the payment of a plugin, or of a plan when there is no key. */
export function useConfirmation(plugin?: string) {
	const isPlan = plugin === undefined
	const isBought = (purchases: Outputs['billing']['purchases']) => purchases.some(purchase => purchase.plugin === plugin && purchase.status === 'paid')
	const subscription = useQuery(api.billing.subscription.queryOptions(undefined, { enabled: isPlan, refetchInterval: askUntil(Boolean) }))
	const purchases = useQuery(api.billing.purchases.queryOptions(undefined, { enabled: !isPlan, refetchInterval: askUntil(isBought) }))
	const hasPlan = isPlan && Boolean(subscription.data)
	useEffect(() => {
		// The account was read before the confirmation, with the previous plan.
		if (hasPlan) void queryClient.invalidateQueries(api.auth.current.queryFilter())
	}, [hasPlan])
	const { data, error, refetch } = isPlan ? subscription : purchases
	return {
		isConfirmed: hasPlan || (!isPlan && isBought(purchases.data ?? [])),
		hasAnswer: data !== undefined,
		error,
		retry: () => void refetch(),
	}
}
