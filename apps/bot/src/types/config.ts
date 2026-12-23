export interface Config {
	pluginsFolder: string
	dataFolder: string
	language: string
	token: string
	/** Started by `fragment dev`, which asks for a reload after each build. */
	dev: boolean
	/** Replaces the address of the Discord API. Only local mode reads it. */
	discordApi?: string
}
