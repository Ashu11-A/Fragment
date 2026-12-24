import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { api, queryClient } from '../../shared/api'
import { refresh } from '../bots/useBot'

export function usePluginList(search?: string) {
	return useQuery(api.plugins.list.queryOptions({ search }))
}

/** The payment happens in the page of the service. */
export function useBuying() {
	return useMutation(api.billing.buy.mutationOptions({
		onSuccess: ({ url }) => window.location.assign(url),
	}))
}

/** Ends in the plugins of the bot, which show how the installation goes. */
export function useInstallation() {
	const navigate = useNavigate()
	return useMutation(api.bots.installPlugin.mutationOptions({
		onSuccess: async (_, { id }) => {
			await refresh(id)
			await navigate({ to: '/bots/$botId/plugins', params: { botId: id } })
		},
		// The price can have changed since the screen loaded.
		onError: (_, { plugin }) => queryClient.invalidateQueries(api.plugins.get.queryFilter({ key: plugin })),
	}))
}
