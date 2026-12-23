import { apiToBot, HELLO_TIMEOUT_MS, methods, PROTOCOL_VERSION, type BotToApi, type Ready, type Settings } from '@fragment/protocol/bot'
import { version } from '../package.json'
import type { ApiAccess } from './types/config'
import type { Activity } from './types/link'

const FIRST_WAIT_MS = 1000
const MAX_WAIT_MS = 30_000
const PING_INTERVAL_MS = 30_000
/** Activity records kept while the API is away. */
const MAX_PENDING = 100
/** Keeps a record far below the size limit of a message. */
const MAX_RECORD_LENGTH = 2000

/** Connection of the bot to the API. Only a refused credential ends it. */
export class Link {
	/** Present only after the API accepted `hello`. */
	private socket?: WebSocket
	private report?: Ready['data']
	private pending: Activity[] = []
	private attempts = 0
	private readonly accepted = Promise.withResolvers<string>()

	constructor(private readonly access: ApiAccess) {}

	/** Discord token, available when the API accepts the bot for the first time. */
	get token() {
		return this.accepted.promise
	}

	/** Stays connected, and throws when the API refuses the credential. `apply` receives the settings of each connection and each change. */
	async follow(apply: (settings: Settings) => void): Promise<never> {
		while (true) {
			const reason = await this.connect(apply)
			const wait = Math.min(FIRST_WAIT_MS * 2 ** this.attempts++, MAX_WAIT_MS)
			// The random part keeps all bots from coming back at the same instant when the API restarts.
			const delay = Math.round(wait * (0.5 + Math.random() / 2))
			console.warn(`[bot] Sem conexão com a API (${reason}). Nova tentativa em ${(delay / 1000).toFixed(1)} s.`)
			await Bun.sleep(delay)
		}
	}

	/** The API also receives this report again after each reconnection. */
	ready(report: Ready['data']) {
		this.report = report
		this.socket?.send(encode({ type: 'event', name: 'ready', data: report }))
	}

	record(level: Activity['level'], plugin: Activity['plugin'], message: string) {
		if (!message) return
		const activity = { at: new Date().toISOString(), level, plugin, message: message.slice(0, MAX_RECORD_LENGTH) }
		if (this.socket) this.socket.send(encode({ type: 'event', name: 'activity', data: activity }))
		else this.pending = [...this.pending, activity].slice(-MAX_PENDING)
	}

	/** Resolves with the reason when the connection ends. */
	private connect(apply: (settings: Settings) => void) {
		return new Promise<string>((resolve, reject) => {
			const socket = new WebSocket(this.access.url)
			let failure: string | undefined
			const limit = setTimeout(() => {
				failure = 'a API não respondeu a tempo'
				socket.terminate()
			}, HELLO_TIMEOUT_MS)
			// Without traffic, the bot would not notice that the machine of the API is gone.
			const ping = setInterval(() => this.socket?.ping(), PING_INTERVAL_MS)

			socket.onopen = () => socket.send(encode({
				type: 'request',
				id: 'hello',
				method: 'hello',
				params: { protocolVersion: PROTOCOL_VERSION, botVersion: version, credential: this.access.credential },
			}))
			socket.onmessage = ({ data }) => {
				const message = apiToBot.parse(JSON.parse(String(data)))
				if (message.type === 'event') return apply(message.data)
				clearTimeout(limit)
				if ('error' in message) {
					failure = message.error.message
					if (message.error.code === 'unauthorized') reject(new Error(`A API recusou a credencial do bot: ${failure}`))
					return socket.close()
				}
				const { token, ...settings } = methods.hello.result.parse(message.result)
				apply(settings)
				this.accept(socket, token)
			}
			socket.onclose = ({ code, reason }) => {
				clearTimeout(limit)
				clearInterval(ping)
				this.socket = undefined
				resolve(failure ?? (reason || `código ${code}`))
			}
		})
	}

	private accept(socket: WebSocket, token: string) {
		console.log('[bot] Conectado à API.')
		this.socket = socket
		this.attempts = 0
		this.accepted.resolve(token)
		if (this.report) this.ready(this.report)
		for (const data of this.pending) socket.send(encode({ type: 'event', name: 'activity', data }))
		this.pending = []
	}
}

function encode(message: BotToApi) {
	return JSON.stringify(message)
}
