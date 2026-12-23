/** What the build reads from the `package.json` of a plugin. */
export interface PluginPackage {
	name: string
	version: string
	/** File whose default export is the plugin. */
	module: string
}
