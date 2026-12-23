import { botToApi, type ApiToBot, type BotToApi, type Ready } from '@fragment/protocol/bot'
import type { FastifyBaseLogger } from 'fastify'
import type { WebSocket } from 'ws'
import { Bot } from '../database/entity/Bot'
import { fleet } from '../services/fleet'
import { vault } from '../services/vault'
import type { BotLink } from '../types/gateway'
import { Connection } from './connection'
import { Refusal } from './refusal'

type Hello = Extract<BotToApi, { type: 'request' }>

export class BotConnection extends Connection<BotToApi, ApiToBot> implements BotLink {
	report?: Ready['data']
	private botId!: number

	constructor(socket: WebSocket, log: FastifyBaseLogger) {
		super(socket, botToApi, log)
	}

	protected async identify({ credential }: Hello['params']) {
		const owner = vault.readCredential(credential)
		if (!owner || !await Bot.existsBy({ id: owner.botId, credentialVersion: owner.version })) {
			throw new Refusal('unauthorized', 'A credencial deste bot não é válida.')
		}
		this.botId = owner.botId
	}

	protected register() {
		fleet.connectBot(this.botId, this)
	}

	protected unregister() {
		fleet.disconnectBot(this.botId, this)
	}

	protected async welcome() {
		const { token } = await Bot.findOneByOrFail({ id: this.botId })
		return { ...await fleet.settings(this.botId), token: vault.decrypt(token) }
	}

	protected async receive(message: Exclude<BotToApi, Hello>) {
		if (message.name === 'activity') return fleet.record(this.botId, message.data)
		this.report = message.data
		await fleet.receiveReady(this.botId, message.data)
	}
}
