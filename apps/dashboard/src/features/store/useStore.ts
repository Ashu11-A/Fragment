import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { api } from '../../shared/api'
import { refresh } from '../bots/useBot'

export function usePluginList(search?: string) {
	return useQuery(api.plugins.list.queryOptions({ search }))
}

/** Ends in the plugins of the bot, which show how the installation goes. */
export function useInstallation() {
	const navigate = useNavigate()
	return useMutation(api.bots.installPlugin.mutationOptions({
		onSuccess: async (_, { id }) => {
			await refresh(id)
			await navigate({ to: '/bots/$botId/plugins', params: { botId: id } })
		},
	}))
}
