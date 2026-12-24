import type { ApiToBot, BotToApi, protocolError, Ready } from '@fragment/protocol/bot'
import type { ApiToDaemon, DaemonToApi } from '@fragment/protocol/daemon'
import type { z } from 'zod'
import type { Activity } from '../database/entity/Activity'

export type ProtocolError = z.infer<typeof protocolError>
export type Incoming = DaemonToApi | BotToApi
export type Outgoing = ApiToDaemon | ApiToBot

type DaemonEvent<Name> = Extract<DaemonToApi, { name: Name }>['data']
export type InstanceStatus = DaemonEvent<'instance.status'>
export type InstanceStats = DaemonEvent<'instance.stats'>
export type InstanceLog = DaemonEvent<'instance.log'>
export type ActivityRecord = Extract<BotToApi, { name: 'activity' }>['data']

type CommandOf<Message> = Message extends { method: unknown, params: unknown } ? Pick<Message, 'method' | 'params'> : never
/** A request to a node, without the id that the connection gives. */
export type NodeCommand = CommandOf<ApiToDaemon>
/** Receives the error of the node, or null and the result on success. Not called when the connection ends first. */
export type Answered = (error: ProtocolError | null, result?: unknown) => Promise<void>

/** Connection of a node, as the `Fleet` sees it. */
export interface NodeLink {
	send(message: ApiToDaemon): void
	/** `ended` is called instead of `answered` when the connection ends first. */
	request(command: NodeCommand, answered: Answered, ended?: () => void): void
	terminate(): void
}

/** Connection of a bot, as the `Fleet` sees it. */
export interface BotLink {
	/** Last `ready` of this connection. The bot is online from the first one on. */
	report?: Ready['data']
	send(message: ApiToBot): void
	terminate(): void
}

/** What the `Fleet` tells the rest of the API, only about bots that belong to the node that spoke. */
export interface FleetEvents {
	status: [status: InstanceStatus]
	stats: [stats: InstanceStats]
	log: [log: InstanceLog]
	online: [botId: number, isOnline: boolean]
	activity: [activity: Activity]
	/** The node confirmed the removal and the row is gone. */
	removed: [botId: number]
}
