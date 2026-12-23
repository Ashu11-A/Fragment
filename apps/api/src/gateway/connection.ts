import { type failure, HELLO_TIMEOUT_MS, MAX_MESSAGE_BYTES } from '@fragment/protocol/daemon'
import type { FastifyBaseLogger } from 'fastify'
import type { WebSocket } from 'ws'
import type { z } from 'zod'
import { otherVersion, requestEnvelope } from '../schemas/gateway'
import type { Incoming, Outgoing } from '../types/gateway'
import { Refusal } from './refusal'

const PING_INTERVAL_MS = 30_000

type Request<Input extends Incoming> = Extract<Input, { type: 'request' }>

/** One WebSocket: size, format, `hello` and order of the messages. The subclasses know who is on the other side. */
export abstract class Connection<Input extends Incoming, Output extends Outgoing> {
	/** One message at a time, so that a status never passes the previous one. */
	private queue = Promise.resolve()
	private stage: 'new' | 'greeting' | 'open' = 'new'
	/** Messages that wait for the answer of `hello`, which has to be the first. */
	private held: Output[] = []
	private isAlive = true
	private readonly limit: NodeJS.Timeout
	private readonly ping: NodeJS.Timeout

	constructor(
		private readonly socket: WebSocket,
		private readonly schema: z.ZodType<Input>,
		protected readonly log: FastifyBaseLogger,
	) {
		this.limit = setTimeout(() => this.refuse(new Refusal('unauthorized', 'O hello não chegou a tempo.')), HELLO_TIMEOUT_MS)
		// Without traffic, a machine that is gone would stay online.
		this.ping = setInterval(() => this.checkLife(), PING_INTERVAL_MS)
		socket.on('pong', () => {
			this.isAlive = true
		})
		socket.on('message', (data: Buffer) => this.enqueue(data))
		socket.on('close', () => this.end())
		socket.on('error', error => log.warn(error))
	}

	/** Checks the credential. Throws a `Refusal` when it is wrong. */
	protected abstract identify(params: Request<Input>['params']): Promise<void>
	/** Makes the connection known. From here on it can receive messages, delivered after the answer of `hello`. */
	protected abstract register(): void
	protected abstract unregister(): void
	/** Result of `hello`. */
	protected abstract welcome(): Promise<unknown>
	protected abstract receive(message: Exclude<Input, { type: 'request' }>): Promise<void>

	send(message: Output) {
		if (this.stage === 'open') this.socket.send(JSON.stringify(message))
		else this.held.push(message)
	}

	terminate() {
		this.socket.terminate()
	}

	private get isConnected() {
		return this.socket.readyState === this.socket.OPEN
	}

	private enqueue(data: Buffer) {
		// `maxPayload` has no effect on Bun.
		if (data.byteLength > MAX_MESSAGE_BYTES) return this.refuse(new Refusal('invalid_message', 'A mensagem passa de 1 MB.'))
		this.queue = this.queue.then(() => this.read(data.toString()))
	}

	private async read(text: string) {
		if (!this.isConnected) return
		let requestId: string | undefined
		try {
			const content = parse(text)
			const request = requestEnvelope.safeParse(content).data
			requestId = request?.id
			if (otherVersion.safeParse(request?.params).success) throw new Refusal('unsupported_version', 'A API usa outra versão do protocolo.')
			const { data: message } = this.schema.safeParse(content)
			if (!message) throw new Refusal('invalid_message', 'A mensagem não segue o protocolo.')
			await this.handle(message)
		} catch (error) {
			if (!(error instanceof Refusal)) this.log.error(error)
			this.refuse(error instanceof Refusal ? error : new Refusal('failed', 'Erro interno da API.'), requestId)
		}
	}

	private async handle(message: Input) {
		if (isRequest(message)) return this.greet(message)
		if (this.stage !== 'open') throw new Refusal('unauthorized', 'A primeira mensagem precisa ser o hello.')
		await this.receive(message as Exclude<Input, { type: 'request' }>)
	}

	private async greet({ id, params }: Request<Input>) {
		if (this.stage !== 'new') throw new Refusal('invalid_message', 'O hello só pode ser enviado uma vez.')
		clearTimeout(this.limit)
		await this.identify(params)
		// Closed during the check: nobody would unregister it.
		if (!this.isConnected) return
		this.stage = 'greeting'
		this.register()
		const result = await this.welcome()
		this.socket.send(JSON.stringify({ type: 'response', id, result }))
		this.stage = 'open'
		for (const message of this.held.splice(0)) this.send(message)
	}

	private refuse(refusal: Refusal, requestId?: string) {
		this.log.warn({ code: refusal.code }, refusal.message)
		if (requestId) {
			const answer = { type: 'response', id: requestId, error: { code: refusal.code, message: refusal.message } } satisfies z.infer<typeof failure>
			this.socket.send(JSON.stringify(answer))
		}
		this.socket.close(refusal.closeCode, refusal.code)
	}

	private checkLife() {
		if (!this.isAlive) return this.terminate()
		this.isAlive = false
		this.socket.ping()
	}

	private end() {
		clearTimeout(this.limit)
		clearInterval(this.ping)
		if (this.stage !== 'new') this.unregister()
	}
}

function parse(text: string): unknown {
	try {
		return JSON.parse(text)
	} catch {
		throw new Refusal('invalid_message', 'A mensagem não é um JSON.')
	}
}

function isRequest<Input extends Incoming>(message: Input): message is Request<Input> {
	return message.type === 'request'
}
