import websocket from '@fastify/websocket'
import type { FastifyInstance } from 'fastify'
import { BotConnection } from './bot'
import { DaemonConnection } from './daemon'

/** WebSocket of daemons and bots. The credential comes only in `hello`, never in the address. */
export async function gateway(app: FastifyInstance) {
	await app.register(websocket)
	app.get('/gateway/daemon', { websocket: true }, (socket, request) => void new DaemonConnection(socket, request.log))
	app.get('/gateway/bot', { websocket: true }, (socket, request) => void new BotConnection(socket, request.log))
}
