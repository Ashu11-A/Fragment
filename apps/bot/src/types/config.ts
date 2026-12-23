export interface Config {
	pluginsFolder: string
	dataFolder: string
	/** With the API, it is replaced by the language received from there. */
	language: string
	/** Only in local mode. In the other one, the API sends the token. */
	token?: string
	/** Absent in local mode. */
	api?: ApiAccess
	/** Started by `fragment dev`, which asks for a reload after each build. */
	dev: boolean
	/** Replaces the address of the Discord API, in both modes. */
	discordApi?: string
}

export interface ApiAccess {
	/** WebSocket address of the gateway of the bots. */
	url: string
	credential: string
}
