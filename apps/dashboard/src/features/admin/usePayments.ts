import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { api, pollInterval, queryClient, type Outputs } from '../../shared/api'

export type Balance = Outputs['admin']['balances'][number]
export type Sale = Outputs['admin']['sales']['sales'][number]

/** What the address of the screen keeps. */
export interface PaymentSearch {
	/** Of the sales, from 1. */
	page?: number
}

/** Asks again from time to time, because the services confirm sales and refunds later. */
export function useBalances() {
	return useQuery(api.admin.balances.queryOptions(undefined, { refetchInterval: pollInterval }))
}

export function usePayoutList() {
	return useQuery(api.admin.payouts.queryOptions())
}

/** The previous answer stays while the next one loads, so the page buttons do not leave the screen. */
export function useSaleList(page: number) {
	return useQuery(api.admin.sales.queryOptions({ page }, { placeholderData: keepPreviousData, refetchInterval: pollInterval }))
}

/** A refusal also updates the lists, because it can mean that the balance changed. */
export function usePayoutRecord() {
	return useMutation(api.admin.registerPayout.mutationOptions({
		onSettled: () => Promise.all([
			queryClient.invalidateQueries(api.admin.balances.queryFilter()),
			queryClient.invalidateQueries(api.admin.payouts.queryFilter()),
		]),
	}))
}

/** A refusal also updates the list, because it can mean that the sale was already refunded. */
export function useRefund() {
	return useMutation(api.admin.refund.mutationOptions({
		onSettled: () => queryClient.invalidateQueries(api.admin.sales.queryFilter()),
	}))
}
