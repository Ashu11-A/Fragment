import { createPublicKey } from 'node:crypto'
import { daemonToApi, type ApiToDaemon, type DaemonToApi, type HelloResult } from '@fragment/protocol/daemon'
import type { FastifyBaseLogger } from 'fastify'
import type { WebSocket } from 'ws'
import { config } from '../config'
import { Node } from '../database/entity/Node'
import { hash } from '../services/accounts'
import { fleet } from '../services/fleet'
import type { Answered, NodeCommand, NodeLink } from '../types/gateway'
import { Connection } from './connection'
import { Refusal } from './refusal'

type Hello = Extract<DaemonToApi, { type: 'request' }>

/** Raw key in base64, as the protocol asks. JWK has it in base64url. */
const publicKey = Buffer.from(createPublicKey(config.signingKey).export({ format: 'jwk' }).x!, 'base64url').toString('base64')

export class DaemonConnection extends Connection<DaemonToApi, ApiToDaemon> implements NodeLink {
	private nodeId!: number
	private requests = 0
	private readonly waiting = new Map<string, { answered: Answered, ended?: () => void }>()

	constructor(socket: WebSocket, log: FastifyBaseLogger) {
		super(socket, daemonToApi, log)
	}

	request(command: NodeCommand, answered: Answered, ended?: () => void) {
		const id = String(++this.requests)
		this.waiting.set(id, { answered, ended })
		this.send({ type: 'request', id, ...command })
	}

	protected async identify({ credential, memoryMb, cpu }: Hello['params']) {
		const node = await Node.findOneBy({ tokenHash: hash(credential) })
		if (!node) throw new Refusal('unauthorized', 'O token deste node não é válido.')
		await Node.update(node.id, { memoryMb, cpu })
		this.nodeId = node.id
	}

	protected register() {
		fleet.connectNode(this.nodeId, this)
	}

	protected unregister() {
		fleet.disconnectNode(this.nodeId, this)
		for (const { ended } of this.waiting.values()) ended?.()
	}

	protected async welcome(): Promise<HelloResult> {
		await fleet.removeHidden(this.nodeId)
		return { instances: await fleet.instances(this.nodeId), publicKeys: [publicKey] }
	}

	protected async receive(message: Exclude<DaemonToApi, Hello>) {
		if (message.type === 'response') return this.answer(message)
		switch (message.name) {
			case 'instance.status': return fleet.receiveStatus(this.nodeId, message.data)
			case 'instance.stats': return fleet.receiveStats(this.nodeId, message.data)
			case 'instance.log': return fleet.receiveLog(this.nodeId, message.data)
		}
	}

	private async answer(message: Extract<DaemonToApi, { type: 'response' }>) {
		const request = this.waiting.get(message.id)
		this.waiting.delete(message.id)
		const error = 'error' in message ? message.error : null
		if (error) this.log.warn({ nodeId: this.nodeId, code: error.code }, error.message)
		await request?.answered(error, 'result' in message ? message.result : undefined)
	}
}
