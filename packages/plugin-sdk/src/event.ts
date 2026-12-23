import type { ClientEvents } from 'discord.js'
import type { EventData } from './types/event'

export class Event<const Name extends keyof ClientEvents = keyof ClientEvents> {
	constructor(readonly data: EventData<Name>) {}
}
