/** What the build reads from the `package.json` of a plugin. */
export interface PluginPackage {
	name: string
	version: string
	/** File whose default export is the plugin. */
	module: string
}

/** Answer of the API to a plugin that it accepted for review. */
export interface Submission {
	key: string
	version: string
	status: 'pending' | 'approved' | 'refused' | 'withdrawn'
}
