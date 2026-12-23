import type { ClientEvents } from 'discord.js'

export interface EventData<Name extends keyof ClientEvents = keyof ClientEvents> {
	name: string
	event: Name
	once?: boolean
	run(...args: ClientEvents[Name]): Promise<void>
}

export interface CronData<Metadata = unknown> {
	name: string
	cron: string
	once?: boolean
	metadata?: Metadata
	exec(cron: CronData<Metadata>): void | Promise<void>
}
