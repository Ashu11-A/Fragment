import type { PluginHost } from '@fragment/plugin-sdk'
import type { Ready } from '@fragment/protocol/bot'

export type PluginFailure = Ready['data']['failures'][number]

/** The host of a loaded plugin, which follows the settings of the API. */
export type LiveHost = { -readonly [K in keyof PluginHost]: PluginHost[K] }

/** A plugin with a command that Discord did not accept. */
export interface RefusedPlugin {
	key: string
	error: Error
}
