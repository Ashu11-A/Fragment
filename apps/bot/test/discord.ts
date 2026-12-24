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
	RESTJSONErrorCodes,
	SnowflakeUtil,
} from 'discord.js'

export const token = 'fake-discord-token'

type Json = Record<string, unknown>
type Stored = Json & { id: string }
type Channel = Stored & { guild_id: string, permission_overwrites: Stored[] }
type SentInteraction = Json & { token: string, channel_id: string, member: Json }
type Voice = Json & { user_id: string, channel_id: string | null }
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
	/** Each file of a multipart body is in `attachments`, with its content in `text`. */
	body: unknown
}

/** `path` is the source of a regular expression, tested against the path of `RecordedRequest`. */
export interface Failure {
	method: string
	path: string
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

/**
 * `path` is the subcommand, after its group when there is one. A modal without `messageId` was opened by a command.
 * `user` is the id of a member and `roles` replaces the roles of that member. With a message, its channel wins over `channel`.
 */
export type FakeInteraction = { permissions?: string, channel?: string, user?: string, roles?: string[] } & (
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
const channel = (guild_id: string, body: Json): Channel => ({ type: ChannelType.GuildText, position: 0, permission_overwrites: [], nsfw: false, parent_id: null, ...body, guild_id, id: nextId() })
const byId = <T>(items: T[], ids: string[], idOf: (item: T) => string) => Object.fromEntries(items.filter(item => ids.includes(idOf(item))).map(item => [idOf(item), item]))

/** Discord sends the message as JSON in `payload_json` and each file in `files[<attachment id>]`. */
async function readBody(request: Request) {
	if (!request.headers.get('content-type')?.startsWith('multipart/form-data')) {
		const text = await request.text()
		return text ? JSON.parse(text) : undefined
	}
	const form = await request.formData()
	const body = JSON.parse(String(form.get('payload_json')))
	const message = body.data ?? body
	message.attachments = await Promise.all(message.attachments.map(async (attachment: Stored) => {
		const file = form.get(`files[${attachment.id}]`)
		if (!(file instanceof File)) return attachment
		return { ...attachment, filename: file.name, size: file.size, url: `https://cdn.discordapp.com/${file.name}`, text: await file.text() }
	}))
	return body
}

/** Discord REST and gateway in memory. Point `rest.api` of a discord.js client at `api`. */
export class FakeDiscord {
	readonly application = user(nextId(), 'fragment', true)
	readonly caller = user(nextId(), 'member')
	readonly servers: ReturnType<FakeDiscord['createServer']>[] = []
	readonly requests: RecordedRequest[] = []
	readonly identifies: Identify[] = []
	readonly messages = new Map<string, Stored>()
	commands: Stored[] = []
	/** While set, the matching route answers 403, which discord.js does not retry. */
	failure?: Failure

	private readonly recorded = new EventEmitter<{ request: [RecordedRequest] }>()
	private readonly sockets = new Set<Socket>()
	/** Interaction token to the message that `@original` names. */
	private readonly originals = new Map<string, string>()
	private readonly interactions = new Map<string, SentInteraction>()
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

	/** Adds a person to the first server and returns the user id. */
	addMember(name: string, roles?: string[]) {
		const server = this.servers[0]!
		const added = { ...member(roles), user: user(nextId(), name) }
		server.members.push(added)
		server.member_count++
		this.notify(GatewayIntentBits.GuildMembers, GatewayDispatchEvents.GuildMemberAdd, { ...added, guild_id: server.id })
		return added.user.id
	}

	/** Adds a role to the first server and returns its id. */
	addRole(name: string, permissions = '0') {
		const server = this.servers[0]!
		const added = role(nextId(), name, permissions)
		server.roles.push(added)
		this.notify(GatewayIntentBits.Guilds, GatewayDispatchEvents.GuildRoleCreate, { guild_id: server.id, role: added })
		return added.id
	}

	/** Moves a member of the first server to a voice channel. Without `channelId` the member leaves the call. */
	setVoice(userId: string, channelId: string | null = null) {
		const server = this.servers[0]!
		const state = {
			user_id: userId,
			channel_id: channelId,
			session_id: nextId(),
			deaf: false,
			mute: false,
			self_deaf: false,
			self_mute: false,
			self_video: false,
			suppress: false,
			request_to_speak_timestamp: null,
		}
		server.voice_states = server.voice_states.filter(({ user_id }) => user_id !== userId)
		if (channelId) server.voice_states.push(state)
		this.notify(GatewayIntentBits.GuildVoiceStates, GatewayDispatchEvents.VoiceStateUpdate, { ...state, guild_id: server.id, member: this.findMember(server, userId) })
	}

	dispatch(event: string, data: unknown) {
		if (!this.sockets.size) throw new Error('No bot is connected to the fake Discord')
		for (const socket of this.sockets) this.emit(socket, event, data)
	}

	/** Sends the interaction to the bot and returns its id, which starts the path of the reply. */
	interact(interaction: FakeInteraction) {
		const message = this.messageOf(interaction)
		const channel = this.findChannel(String(message?.channel_id ?? interaction.channel ?? this.servers[0]!.channels[0]!.id))
		if (!channel) throw new Error('The fake Discord does not have the channel of the interaction')
		const server = this.findServer(channel.guild_id)!
		const caller = this.findMember(server, interaction.user ?? this.caller.id)
		if (!caller) throw new Error(`The fake Discord has no member ${interaction.user}`)
		if (interaction.roles) caller.roles = interaction.roles
		const id = nextId()
		const payload = {
			id,
			application_id: this.application.id,
			token: `fake-interaction-${id}`,
			version: 1,
			guild_id: server.id,
			guild: { id: server.id, locale: 'pt-BR', features: [] },
			channel_id: channel.id,
			channel,
			member: { ...caller, permissions: interaction.permissions ?? everything },
			app_permissions: everything,
			locale: 'pt-BR',
			guild_locale: 'pt-BR',
			entitlements: [],
			authorizing_integration_owners: { 0: server.id },
			context: InteractionContextType.Guild,
			attachment_size_limit: 10_485_760,
			...message && { message },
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
			channels: [channel(id, { name: 'general' })],
			members: [{ ...member([admin]), user: this.application }, { ...member(), user: this.caller }],
			member_count: 2,
			joined_at: now(),
			preferred_locale: 'pt-BR',
			unavailable: false,
			features: [],
			emojis: [],
			stickers: [],
			threads: [],
			presences: [],
			voice_states: [] as Voice[],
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

	private findServer(id: string) {
		return this.servers.find(server => server.id === id)
	}

	private findChannel(id: string) {
		return this.servers.flatMap(({ channels }) => channels).find(channel => channel.id === id)
	}

	private findMember(server: FakeDiscord['servers'][number], id: string) {
		return server.members.find(({ user }) => user.id === id)
	}

	/** A component without `messageId` is in the panel message. */
	private messageOf(interaction: FakeInteraction) {
		if (!('id' in interaction)) return
		if (interaction.messageId) return this.findMessage(interaction.messageId)
		if (interaction.kind !== 'modal') return this.panel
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
					data: { id: this.commands.find(command => command.name === name)?.id ?? nextId(), name, type: ApplicationCommandType.ChatInput, options: nested, resolved: this.resolve(options.map(({ value }) => String(value))) },
				}
			}
			case 'button':
				return {
					type: InteractionType.MessageComponent,
					data: { custom_id: interaction.id, component_type: ComponentType.Button },
				}
			case 'select':
				return {
					type: InteractionType.MessageComponent,
					data: { custom_id: interaction.id, component_type: interaction.type, values: interaction.values, resolved: this.resolve(interaction.values) },
				}
			case 'modal':
				return {
					type: InteractionType.ModalSubmit,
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

	/** The people, roles and channels among the values of an interaction. */
	private resolve(ids: string[]) {
		const members = byId(this.servers.flatMap(({ members }) => members), ids, ({ user }) => user.id)
		return {
			members,
			users: Object.fromEntries(Object.entries(members).map(([id, { user }]) => [id, user])),
			roles: byId(this.servers.flatMap(({ roles }) => roles), ids, ({ id }) => id),
			channels: byId(this.servers.flatMap(({ channels }) => channels), ids, ({ id }) => id),
		}
	}

	private send(socket: Socket, payload: object) {
		socket.send(JSON.stringify(payload))
	}

	private emit(socket: Socket, event: string, data: unknown) {
		this.send(socket, { op: GatewayOpcodes.Dispatch, t: event, s: ++this.sequence, d: data })
	}

	/** Unlike `dispatch`, accepts that no bot is connected and respects the intents. */
	private notify(intent: GatewayIntentBits, event: string, data: unknown) {
		for (const socket of this.sockets) {
			if (socket.data.intents & intent) this.emit(socket, event, data)
		}
	}

	/** Without the GuildMembers intent, Discord sends only the bot in the list of members. */
	private announce(socket: Socket, server: FakeDiscord['servers'][number]) {
		if (!(socket.data.intents & GatewayIntentBits.Guilds)) return
		const members = socket.data.intents & GatewayIntentBits.GuildMembers ? server.members : server.members.filter(({ user }) => user === this.application)
		this.emit(socket, GatewayDispatchEvents.GuildCreate, { ...server, members })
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
			case 'GET servers': return Response.json(this.servers)
			case 'POST servers': return Response.json({ id: this.addServer(body.name) })
			case 'POST members': return Response.json({ id: this.addMember(body.name, body.roles) })
			case 'POST roles': return Response.json({ id: this.addRole(body.name, body.permissions) })
			case 'POST voice': return Response.json(this.setVoice(body.user, body.channel) ?? null)
			case 'POST failure':
			case 'DELETE failure':
				this.failure = body
				return new Response(null, { status: 204 })
			case 'POST interactions': return Response.json({ id: this.interact(body) })
			case 'POST events': return Response.json(this.dispatch(body.event, body.data) ?? null)
			default: return new Response(null, { status: 404 })
		}
	}

	private async answer(request: Request, path: string) {
		const body = await readBody(request)
		const { method } = request
		const { host, searchParams } = new URL(request.url)
		const recorded = { method, path, body }
		this.requests.push(recorded)
		this.recorded.emit('request', recorded)
		if (this.failure?.method === method && new RegExp(this.failure.path).test(path)) {
			return Response.json({ code: RESTJSONErrorCodes.MissingPermissions, message: 'Missing Permissions' }, { status: 403 })
		}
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
			const interaction = this.interactions.values().find(({ token }) => token === section)
			return this.answerMessage(method, last === '@original' ? this.originals.get(section!) : last, body, { channel_id: interaction?.channel_id })
		}
		if (root === 'channels') return this.answerChannel(method, owner!, section, item, body)
		if (root === 'guilds') return this.answerServer(method, owner!, section, item, body)
		if (root === 'users') {
			const found = this.servers.flatMap(({ members }) => members).find(({ user }) => user.id === owner)
			return found ? Response.json(found.user) : this.missing(RESTJSONErrorCodes.UnknownUser)
		}
		return this.missing()
	}

	private missing(code: RESTJSONErrorCodes = RESTJSONErrorCodes.GeneralError) {
		return Response.json({ code, message: '404: Not Found' }, { status: 404 })
	}

	private answerServer(method: string, id: string, section: string | undefined, item: string | undefined, body: Json) {
		const server = this.findServer(id)
		if (!server) return this.missing(RESTJSONErrorCodes.UnknownGuild)
		switch (`${method} ${section}`) {
			case 'GET channels': return Response.json(server.channels)
			case 'POST channels': {
				const created = channel(id, body)
				server.channels.push(created)
				this.notify(GatewayIntentBits.Guilds, GatewayDispatchEvents.ChannelCreate, created)
				return Response.json(created, { status: 201 })
			}
			case 'GET members': {
				const found = this.findMember(server, item!)
				return found ? Response.json(found) : this.missing(RESTJSONErrorCodes.UnknownMember)
			}
			case 'GET roles': {
				const found = server.roles.find(role => role.id === item)
				return found ? Response.json(found) : this.missing(RESTJSONErrorCodes.UnknownRole)
			}
			default: return this.missing()
		}
	}

	private answerChannel(method: string, id: string, section: string | undefined, item: string | undefined, body: Json) {
		const channel = this.findChannel(id)
		if (!channel) return this.missing(RESTJSONErrorCodes.UnknownChannel)
		if (section === 'messages') return this.answerMessage(method, item, body, { channel_id: id })
		if (section === 'permissions') {
			const others = channel.permission_overwrites.filter(overwrite => overwrite.id !== item)
			this.editChannel(channel, { permission_overwrites: method === 'PUT' ? [...others, { ...body, id: item }] : others })
			return new Response(null, { status: 204 })
		}
		if (section) return this.missing()
		if (method === 'PATCH') this.editChannel(channel, body)
		if (method === 'DELETE') this.deleteChannel(channel)
		return Response.json(channel)
	}

	private editChannel(channel: Channel, body: Json) {
		Object.assign(channel, body)
		this.notify(GatewayIntentBits.Guilds, GatewayDispatchEvents.ChannelUpdate, channel)
	}

	/** Takes the messages of the channel with it and disconnects who is in the call. */
	private deleteChannel(channel: Channel) {
		const server = this.findServer(channel.guild_id)!
		server.channels = server.channels.filter(item => item !== channel)
		for (const message of this.messages.values()) {
			if (message.channel_id === channel.id) this.messages.delete(message.id)
		}
		this.notify(GatewayIntentBits.Guilds, GatewayDispatchEvents.ChannelDelete, channel)
		for (const { user_id, channel_id } of server.voice_states) {
			if (channel_id === channel.id) this.setVoice(user_id)
		}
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

	private answerMessage(method: string, id = '', body: Json, extra: Json) {
		if (method === 'POST') return Response.json(this.createMessage(body, extra))
		const message = method === 'PATCH' ? this.editMessage(id, body) : this.messages.get(id)
		if (!message) return this.missing(RESTJSONErrorCodes.UnknownMessage)
		if (method !== 'DELETE') return Response.json(message)
		this.messages.delete(message.id)
		const { guild_id } = this.findChannel(String(message.channel_id))!
		this.notify(GatewayIntentBits.GuildMessages, GatewayDispatchEvents.MessageDelete, { id: message.id, channel_id: message.channel_id, guild_id })
		return new Response(null, { status: 204 })
	}

	private answerCallback(id: string, { type, data = {} }: { type: InteractionResponseType, data?: Json }, withResponse: boolean) {
		const interaction = this.interactions.get(id)
		if (!interaction) return this.missing()
		const message = this.applyCallback(interaction, type, data)
		if (message) this.originals.set(interaction.token, message.id)
		if (!withResponse) return new Response(null, { status: 204 })
		return Response.json({
			interaction: { id, type: interaction.type, response_message_id: message?.id },
			resource: { type, message },
		})
	}

	private applyCallback(interaction: SentInteraction, type: InteractionResponseType, data: Json) {
		const source = interaction.message as Stored | undefined
		switch (type) {
			case InteractionResponseType.ChannelMessageWithSource:
			case InteractionResponseType.DeferredChannelMessageWithSource: {
				const loading = type === InteractionResponseType.DeferredChannelMessageWithSource ? MessageFlags.Loading : 0
				return this.createMessage(data, {
					channel_id: interaction.channel_id,
					flags: Number(data.flags ?? 0) | loading,
					interaction_metadata: { id: interaction.id, type: interaction.type, user: interaction.member.user, authorizing_integration_owners: {} },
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
