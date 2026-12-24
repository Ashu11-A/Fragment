import { useQuery } from '@tanstack/react-query'
import { api, type Outputs } from '../../shared/api'

/** A plugin of the store in its newest published version. */
export type PluginDetail = Outputs['plugins']['get']

export function usePlugin(key: string) {
	return useQuery(api.plugins.get.queryOptions({ key }))
}
