import type { Ready } from '@fragment/protocol/bot'

export type PluginFailure = Ready['data']['failures'][number]

/** A plugin with a command that Discord did not accept. */
export interface RefusedPlugin {
	key: string
	error: Error
}
