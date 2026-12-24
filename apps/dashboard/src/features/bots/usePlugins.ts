import { useMutation } from '@tanstack/react-query'
import { api, type Outputs } from '../../shared/api'
import { refresh } from './useBot'

export type InstalledPlugin = Outputs['bots']['get']['plugins'][number]

export function usePluginUpdate(botId: number) {
	return useMutation(api.bots.updatePlugin.mutationOptions({ onSuccess: () => refresh(botId) }))
}

export function usePluginRemoval(botId: number) {
	return useMutation(api.bots.removePlugin.mutationOptions({ onSuccess: () => refresh(botId) }))
}
