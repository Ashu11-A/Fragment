import { useMutation, useQuery } from '@tanstack/react-query'
import { api, pollInterval, queryClient, type Outputs } from '../../shared/api'

export type Node = Outputs['nodes']['list'][number]

/** Asks again from time to time, because a node connects and disconnects on its own. */
export function useNodeList() {
	return useQuery(api.nodes.list.queryOptions(undefined, { refetchInterval: pollInterval }))
}

/** The answer has the token, which the API never gives again. */
export function useNodeCreation() {
	return useMutation(api.nodes.create.mutationOptions({ onSuccess: refresh }))
}

export function useNodeMaintenance() {
	return useMutation(api.nodes.maintenance.mutationOptions({ onSuccess: refresh }))
}

export function useNodeDeletion() {
	return useMutation(api.nodes.delete.mutationOptions({ onSuccess: refresh }))
}

const refresh = () => queryClient.invalidateQueries(api.nodes.list.queryFilter())
