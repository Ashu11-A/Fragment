import { EventEmitter, on } from 'node:events'
import { parseArgs } from 'node:util'
import type { ServerWebSocket } from 'bun'
import {
	ApplicationCommandOptionType,
	ApplicationCommandType,
	ChannelType,
	ComponentType,
	GatewayDispatchEvents,
	GatewayIntentBits,
	GatewayOpcodes,
	InteractionContextType,
	InteractionResponseType,
	InteractionType,
	MessageFlags,
	MessageType,
	PermissionsBitField,
	SnowflakeUtil,
} from 'discord.js'

export const token = 'fake-discord-token'

type Json = Record<string, unknown>
type Stored = Json & { id: string }
/** `host` is the address the bot used, which inside a container is not the loopback one. */
type Session = { host: string, intents: number }
type Socket = ServerWebSocket<Session>
type SelectType =
	| ComponentType.StringSelect
	| ComponentType.UserSelect
	| ComponentType.RoleSelect
	| ComponentType.ChannelSelect
	| ComponentType.MentionableSelect

export interface RecordedRequest {
	method: string
	/** Without the `/api/v10` prefix and the query. */
	path: string
	body: unknown
}

export interface Identify {
	token: string
	intents: number
}

interface CommandOption {
	name: string
	type: ApplicationCommandOptionType
	value: string | number | boolean
	focused?: boolean
}

/** `path` is the subcommand, after its group when there is one. A modal without `messageId` was opened by a command. */
export type FakeInteraction = { permissions?: string } & (
	| { kind: 'command' | 'autocomplete', name: string, path?: string[], options?: CommandOption[] }
	| { kind: 'button', id: string, messageId?: string }
	| { kind: 'select', id: string, type: SelectType, values: string[], messageId?: string }
	| { kind: 'modal', id: string, fields: Record<string, string>, messageId?: string }
)

const everything = PermissionsBitField.All.toString()
const nextId = () => SnowflakeUtil.generate().toString()
const now = () => new Date().toISOString()

const user = (id: string, username: string, bot = false) => ({ id, username, discriminator: '0', global_name: username, avatar: null, bot })
const member = (roles: string[] = []) => ({ roles, joined_at: now(), deaf: false, mute: false, flags: 0, nick: null, avatar: null })
const role = (id: string, name: string, permissions: string) => ({
	id, name, permissions, position: 0, color: 0, colors: { primary_color: 0, secondary_color: null, tertiary_color: null }, hoist: false, managed: false, mentionable: false, flags: 0,
})
const channel = (id: string, name: string) => ({ id, name, type: ChannelType.GuildText, position: 0, permission_overwrites: [], nsfw: false, parent_id: null })
const byId = <T>(ids: string[], create: (id: string) => T) => Object.fromEntries(ids.map(id => [id, create(id)]))

/** Discord REST and gateway in memory. Point `rest.api` of a discord.js client at `api`. */
export class FakeDiscord {
	readonly application = user(nextId(), 'fragment', true)
	readonly caller = user(nextId(), 'member')
	readonly servers: ReturnType<FakeDiscord['createServer']>[] = []
	readonly requests: RecordedRequest[] = []
	readonly identifies: Identify[] = []
	readonly messages = new Map<string, Stored>()
	commands: Stored[] = []

	private readonly recorded = new EventEmitter<{ request: [RecordedRequest] }>()
	private readonly sockets = new Set<Socket>()
	/** Interaction token to the message that `@original` names. */
	private readonly originals = new Map<string, string>()
	private readonly interactions = new Map<string, Json>()
	private readonly panel: Stored
	private readonly http: Bun.Server<Session>
	private sequence = 0

	constructor(port = 0) {
		this.servers.push(this.createServer('First server'))
		this.panel = this.createMessage({ content: 'Panel' })
		this.http = Bun.serve<Session>({
			port,
			hostname: '0.0.0.0',
			fetch: (request, server) => {
				const { host, pathname } = new URL(request.url)
				if (pathname === '/gateway') return server.upgrade(request, { data: { host, intents: 0 } }) ? undefined : new Response(null, { status: 426 })
				if (pathname.startsWith('/fake/')) return this.control(request, pathname.slice('/fake/'.length))
				return this.answer(request, decodeURIComponent(pathname).replace(/^\/api\/v\d+/, ''))
			},
			websocket: {
				open: socket => this.send(socket, { op: GatewayOpcodes.Hello, d: { heartbeat_interval: 41_250 } }),
				message: (socket, message) => this.receive(socket, JSON.parse(String(message))),
				close: socket => void this.sockets.delete(socket),
			},
		})
	}

	get port() {
		return this.http.port
	}

	get api() {
		return `http://127.0.0.1:${this.port}/api`
	}

	stop() {
		return this.http.stop(true)
	}

	/** Adds a server while the bot is connected, as when someone invites it. */
	addServer(name: string) {
		const server = this.createServer(name)
		this.servers.push(server)
		for (const socket of this.sockets) this.announce(socket, server)
		return server.id
	}

	dispatch(event: string, data: unknown) {
		if (!this.sockets.size) throw new Error('No bot is connected to the fake Discord')
		for (const socket of this.sockets) this.emit(socket, event, data)
	}

	/** Sends the interaction to the bot and returns its id, which starts the path of the reply. */
	interact(interaction: FakeInteraction) {
		const server = this.servers[0]!
		const id = nextId()
		const payload = {
			id,
			application_id: this.application.id,
			token: `fake-interaction-${id}`,
			version: 1,
			guild_id: server.id,
			guild: { id: server.id, locale: 'pt-BR', features: [] },
			channel_id: server.channels[0]!.id,
			channel: server.channels[0],
			member: { ...member(), user: this.caller, permissions: interaction.permissions ?? everything },
			app_permissions: everything,
			locale: 'pt-BR',
			guild_locale: 'pt-BR',
			entitlements: [],
			authorizing_integration_owners: { 0: server.id },
			context: InteractionContextType.Guild,
			attachment_size_limit: 10_485_760,
			...this.describe(interaction),
		}
		this.interactions.set(id, payload)
		this.dispatch(GatewayDispatchEvents.InteractionCreate, payload)
		return id
	}

	/** Resolves with the first request that matches, already recorded or still to come. The caller sets the time limit in `signal`. */
	async waitFor(match: (request: RecordedRequest) => boolean, signal: AbortSignal) {
		const found = this.requests.find(match)
		if (found) return found
		for await (const [request] of on(this.recorded, 'request', { signal }) as AsyncIterable<[RecordedRequest]>) {
			if (match(request)) return request
		}
		throw signal.reason
	}

	private createServer(name: string) {
		const id = nextId()
		const admin = nextId()
		return {
			id,
			name,
			owner_id: nextId(),
			roles: [role(id, '@everyone', '0'), role(admin, 'Fragment', everything)],
			channels: [channel(nextId(), 'general')],
			members: [{ ...member([admin]), user: this.application }],
			member_count: 2,
			joined_at: now(),
			preferred_locale: 'pt-BR',
			unavailable: false,
			features: [],
			emojis: [],
			stickers: [],
			threads: [],
			presences: [],
			voice_states: [],
			stage_instances: [],
			guild_scheduled_events: [],
			soundboard_sounds: [],
		}
	}

	private createMessage(body: Json, extra: Json = {}): Stored {
		const message = {
			type: MessageType.Default,
			channel_id: this.servers[0]!.channels[0]!.id,
			content: '',
			embeds: [],
			components: [],
			attachments: [],
			mentions: [],
			mention_roles: [],
			mention_everyone: false,
			pinned: false,
			tts: false,
			flags: 0,
			edited_timestamp: null,
			...body,
			...extra,
			id: nextId(),
			author: this.application,
			timestamp: now(),
		}
		this.messages.set(message.id, message)
		return message
	}

	private editMessage(id: string, body: Json) {
		const message = this.messages.get(id)
		if (!message) return
		const flags = Number(body.flags ?? message.flags) & ~MessageFlags.Loading
		return Object.assign(message, body, { flags, edited_timestamp: now() })
	}

	private findMessage(id: string) {
		const message = this.messages.get(id)
		if (!message) throw new Error(`The fake Discord has no message ${id}`)
		return message
	}

	private describe(interaction: FakeInteraction) {
		switch (interaction.kind) {
			case 'command':
			case 'autocomplete': {
				const { kind, name, path = [], options = [] } = interaction
				const nested = path.reduceRight<object[]>((inner, step, index) => [{
					name: step,
					type: index === path.length - 1 ? ApplicationCommandOptionType.Subcommand : ApplicationCommandOptionType.SubcommandGroup,
					options: inner,
				}], options)
				return {
					type: kind === 'command' ? InteractionType.ApplicationCommand : InteractionType.ApplicationCommandAutocomplete,
					data: { id: this.commands.find(command => command.name === name)?.id ?? nextId(), name, type: ApplicationCommandType.ChatInput, options: nested },
				}
			}
			case 'button':
				return {
					type: InteractionType.MessageComponent,
					message: this.findMessage(interaction.messageId ?? this.panel.id),
					data: { custom_id: interaction.id, component_type: ComponentType.Button },
				}
			case 'select':
				return {
					type: InteractionType.MessageComponent,
					message: this.findMessage(interaction.messageId ?? this.panel.id),
					data: { custom_id: interaction.id, component_type: interaction.type, values: interaction.values, resolved: this.resolve(interaction.type, interaction.values) },
				}
			case 'modal':
				return {
					type: InteractionType.ModalSubmit,
					...interaction.messageId && { message: this.findMessage(interaction.messageId) },
					data: {
						custom_id: interaction.id,
						components: Object.entries(interaction.fields).map(([custom_id, value]) => ({
							type: ComponentType.ActionRow,
							components: [{ type: ComponentType.TextInput, custom_id, value }],
						})),
					},
				}
		}
	}

	private resolve(type: SelectType, values: string[]) {
		switch (type) {
			case ComponentType.StringSelect: return undefined
			case ComponentType.RoleSelect: return { roles: byId(values, id => role(id, 'role', '0')) }
			case ComponentType.ChannelSelect: return { channels: byId(values, id => channel(id, 'channel')) }
			case ComponentType.UserSelect:
			case ComponentType.MentionableSelect:
				return { users: byId(values, id => user(id, 'selected')), members: byId(values, () => member()) }
		}
	}

	private send(socket: Socket, payload: object) {
		socket.send(JSON.stringify(payload))
	}

	private emit(socket: Socket, event: string, data: unknown) {
		this.send(socket, { op: GatewayOpcodes.Dispatch, t: event, s: ++this.sequence, d: data })
	}

	private announce(socket: Socket, server: FakeDiscord['servers'][number]) {
		if (socket.data.intents & GatewayIntentBits.Guilds) this.emit(socket, GatewayDispatchEvents.GuildCreate, server)
	}

	private receive(socket: Socket, { op, d }: { op: GatewayOpcodes, d: Identify }) {
		if (op === GatewayOpcodes.Heartbeat) return this.send(socket, { op: GatewayOpcodes.HeartbeatAck })
		if (op !== GatewayOpcodes.Identify) return
		this.identifies.push(d)
		socket.data.intents = d.intents
		this.sockets.add(socket)
		this.emit(socket, GatewayDispatchEvents.Ready, {
			v: 10,
			user: this.application,
			application: { id: this.application.id, flags: 0 },
			guilds: this.servers.map(({ id }) => ({ id, unavailable: true })),
			session_id: nextId(),
			resume_gateway_url: `ws://${socket.data.host}/gateway`,
		})
		for (const server of this.servers) this.announce(socket, server)
	}

	/** Lets another process drive the fake. These calls are not recorded. */
	private async control(request: Request, action: string) {
		const body = request.method === 'POST' ? JSON.parse(await request.text()) : undefined
		switch (`${request.method} ${action}`) {
			case 'GET requests': return Response.json(this.requests)
			case 'GET identifies': return Response.json(this.identifies)
			case 'GET messages': return Response.json([...this.messages.values()])
			case 'POST servers': return Response.json({ id: this.addServer(body.name) })
			case 'POST interactions': return Response.json({ id: this.interact(body) })
			case 'POST events': return Response.json(this.dispatch(body.event, body.data) ?? null)
			default: return new Response(null, { status: 404 })
		}
	}

	private async answer(request: Request, path: string) {
		const text = await request.text()
		const body = text ? JSON.parse(text) : undefined
		const { method } = request
		const { host, searchParams } = new URL(request.url)
		const recorded = { method, path, body }
		this.requests.push(recorded)
		this.recorded.emit('request', recorded)
		if (method === 'GET' && path === '/gateway/bot') {
			return Response.json({
				url: `ws://${host}/gateway`,
				shards: 1,
				session_start_limit: { total: 1000, remaining: 1000, reset_after: 0, max_concurrency: 1 },
			})
		}
		const [root, owner, section, item, last] = path.slice(1).split('/')
		if (root === 'applications' && section === 'commands') return this.answerCommand(method, item, body)
		if (root === 'interactions' && item === 'callback') return this.answerCallback(owner!, body, searchParams.get('with_response') === 'true')
		if (root === 'webhooks') {
			const original = this.originals.get(section!)
			return this.answerMessage(method, last === '@original' ? original : last, body)
		}
		if (root === 'channels' && section === 'messages') return this.answerMessage(method, item, body, { channel_id: owner })
		return this.missing()
	}

	private missing() {
		return Response.json({ code: 0, message: '404: Not Found' }, { status: 404 })
	}

	private createCommand(body: Json): Stored {
		return {
			type: ApplicationCommandType.ChatInput,
			description: '',
			default_member_permissions: null,
			nsfw: false,
			contexts: null,
			integration_types: [0],
			...body,
			id: this.commands.find(command => command.name === body.name)?.id ?? nextId(),
			application_id: this.application.id,
			version: nextId(),
		}
	}

	private answerCommand(method: string, id: string | undefined, body: Json | Json[]) {
		if (Array.isArray(body)) {
			this.commands = body.map(command => this.createCommand(command))
			return Response.json(this.commands)
		}
		if (method === 'POST') {
			const created = this.createCommand(body)
			this.commands = [...this.commands.filter(command => command.id !== created.id), created]
			return Response.json(created)
		}
		if (!id) return Response.json(this.commands)
		const command = this.commands.find(item => item.id === id)
		if (!command) return this.missing()
		if (method === 'DELETE') {
			this.commands = this.commands.filter(item => item !== command)
			return new Response(null, { status: 204 })
		}
		return Response.json(Object.assign(command, body))
	}

	private answerMessage(method: string, id = '', body: Json, extra?: Json) {
		if (method === 'POST') return Response.json(this.createMessage(body, extra))
		const message = method === 'PATCH' ? this.editMessage(id, body) : this.messages.get(id)
		if (!message) return this.missing()
		if (method !== 'DELETE') return Response.json(message)
		this.messages.delete(message.id)
		return new Response(null, { status: 204 })
	}

	private answerCallback(id: string, { type, data = {} }: { type: InteractionResponseType, data?: Json }, withResponse: boolean) {
		const interaction = this.interactions.get(id)
		if (!interaction) return this.missing()
		const message = this.applyCallback(interaction, type, data)
		if (message) this.originals.set(String(interaction.token), message.id)
		if (!withResponse) return new Response(null, { status: 204 })
		return Response.json({
			interaction: { id, type: interaction.type, response_message_id: message?.id },
			resource: { type, message },
		})
	}

	private applyCallback(interaction: Json, type: InteractionResponseType, data: Json) {
		const source = interaction.message as Stored | undefined
		switch (type) {
			case InteractionResponseType.ChannelMessageWithSource:
			case InteractionResponseType.DeferredChannelMessageWithSource: {
				const loading = type === InteractionResponseType.DeferredChannelMessageWithSource ? MessageFlags.Loading : 0
				return this.createMessage(data, {
					flags: Number(data.flags ?? 0) | loading,
					interaction_metadata: { id: interaction.id, type: interaction.type, user: this.caller, authorizing_integration_owners: {} },
				})
			}
			case InteractionResponseType.UpdateMessage: return this.editMessage(source!.id, data)
			case InteractionResponseType.DeferredMessageUpdate: return source
		}
	}
}

if (import.meta.main) {
	const { values } = parseArgs({ options: { port: { type: 'string', default: '0' } } })
	console.log(new FakeDiscord(Number(values.port)).api)
}
