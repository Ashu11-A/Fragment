import { deepStrictEqual } from 'node:assert'
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto'
import { closeSync, openSync } from 'node:fs'
import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { ready, type Ready } from '@fragment/protocol/bot'
import { $ } from 'bun'
import { token, type FakeDiscord, type FakeInteraction, type Identify, type RecordedRequest } from './discord'

type Service = 'discord' | 'google'
type Account = { id: number, identities: { service: Service }[] }
type Ticket = { id: number, channelId: string, messageId: string, closed: number }
type BotState = { status: string | null, statusReason: string | null, online: boolean }

const root = resolve(import.meta.dir, '../../..')
const daemonFolder = join(root, 'apps/daemon')
const database = `fragment-cloud-db-${process.pid}`
const registry = `fragment-cloud-registry-${process.pid}`
const baseImage = `fragment-bot:cloud-${process.pid}`
/** The names in Docker come from the id. A bot of another API on this machine, which starts at 1, must not have the same. */
const botId = 1_000_000 + process.pid
const instance = `fragment-bot-${botId}`
/** Inside the image of this gate, where `docker logs` then shows the reports that the bot sends only to the API. */
const reporter = `
const { send } = WebSocket.prototype
WebSocket.prototype.send = function (data) {
	if (String(data).startsWith('{"type":"event","name":"ready"')) console.log(data)
	return send.call(this, data)
}`
const person = { id: '100000000000000001', name: 'Gate', email: 'gate@example.com', verified: true }

/** One browser: keeps the cookies and calls the API as the dashboard does. */
class Browser {
	private readonly cookies = new Map<string, string>()

	constructor(private readonly api: string) {}

	/** From the API to the service, back to the API and to the first page. */
	async signIn(service: Service, purpose: 'login' | 'link') {
		let address = `${this.api}/auth/${service}/${purpose}`
		for (const step of ['início', 'autorização', 'retorno']) {
			const response = await this.request(address, { redirect: 'manual' })
			const target = response.headers.get('location')
			if (!target) throw new Error(`Login pelo ${service} parou em ${step}: ${await response.text()}`)
			address = new URL(target, address).href
		}
	}

	query<Output>(route: string) {
		return this.call<Output>(route)
	}

	mutate<Output>(route: string, input: object) {
		return this.call<Output>(route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) })
	}

	/** Resolves when `bots.watch` sends a state that matches. The first one it sends is the current. */
	async watch(match: (state: BotState) => boolean, signal: AbortSignal) {
		const input = encodeURIComponent(JSON.stringify({ id: botId }))
		const { body } = await this.request(`${this.api}/trpc/bots.watch?input=${input}`, { signal })
		let pending = ''
		for await (const chunk of body!.pipeThrough(new TextDecoderStream())) {
			const events = (pending + chunk).split('\n\n')
			pending = events.pop()!
			for (const event of events) {
				const state = JSON.parse(/^data: (.+)$/m.exec(event)?.[1] ?? '{}') as BotState
				if (state.status === 'failed') throw new Error(`O bot falhou: ${state.statusReason}`)
				if (match(state)) return
			}
		}
		throw new Error('A API encerrou bots.watch.')
	}

	private async call<Output>(route: string, init?: RequestInit) {
		const response = await this.request(`${this.api}/trpc/${route}`, init)
		const { result, error } = await response.json() as { result: { data: Output }, error?: { message: string } }
		if (error) throw new Error(`${route}: ${error.message}`)
		return result.data
	}

	private async request(address: string, init: RequestInit = {}) {
		const headers = new Headers(init.headers)
		headers.set('cookie', [...this.cookies].map(pair => pair.join('=')).join('; '))
		const response = await fetch(address, { ...init, headers })
		for (const cookie of response.headers.getSetCookie()) {
			const [name, value] = cookie.split(';', 1)[0]!.split('=')
			this.cookies.set(name!, value!)
		}
		return response
	}
}

const interrupted = new AbortController()
// Without this, Ctrl+C would skip the clean-up.
process.once('SIGINT', () => interrupted.abort(new Error('Interrompido.')))

const temporary = await mkdtemp(join(tmpdir(), 'fragment-cloud-'))
const running = new Map<string, Bun.Subprocess>()

/** Starts a process that has to stay open until `stop`. Its output goes to a file. */
function start(name: string, command: string[], options: { cwd?: string, env?: Record<string, string> } = {}) {
	const log = openSync(join(temporary, `${name}.log`), 'a')
	const child = Bun.spawn(command, { ...options, stdout: log, stderr: log })
	closeSync(log)
	running.set(name, child)
	void child.exited.then(code => {
		if (running.get(name) === child) interrupted.abort(new Error(`O processo ${name} encerrou com o código ${code}.`))
	})
}

async function stop(name: string) {
	const child = running.get(name)
	running.delete(name)
	child?.kill()
	await child?.exited
}

/** Starts a fake service and returns the address it prints. */
async function serve(name: string, workspace: string, file: string, signal: AbortSignal) {
	start(name, [process.execPath, file], { cwd: join(root, workspace) })
	const log = Bun.file(join(temporary, `${name}.log`))
	await until(async () => (await log.text()).includes('\n'), signal)
	return (await log.text()).split('\n', 1)[0]!
}

async function until(test: () => Promise<boolean>, signal: AbortSignal) {
	while (!await test()) {
		signal.throwIfAborted()
		await Bun.sleep(200)
	}
}

const answers = (address: string) => fetch(address).then(() => true, () => false)

async function publishedAddress(container: string, port: number) {
	return (await $`docker port ${container} ${port}`.text()).trim()
}

async function startDatabase(signal: AbortSignal) {
	await $`docker run --detach --name ${database} --env MARIADB_ROOT_PASSWORD=gate --env MARIADB_DATABASE=fragment --publish 127.0.0.1::3306 mariadb:11.8`
	await until(async () => (await $`docker exec ${database} healthcheck.sh --connect --innodb_initialized`.nothrow().quiet()).exitCode === 0, signal)
	return `mysql://root:gate@${await publishedAddress(database, 3306)}/fragment`
}

/** Publishes the bot image in a local registry, because a Docker without the containerd image store only gives a digest to what went through one. */
async function publishImage(discordApi: string, signal: AbortSignal) {
	await $`docker run --detach --name ${registry} --publish 127.0.0.1::5000 registry:3`
	const address = await publishedAddress(registry, 5000)
	await until(() => answers(`http://${address}/v2/`), signal)
	const tag = `${address}/fragment-bot:cloud`
	const dockerfile = `FROM ${baseImage}
ENV FRAGMENT_DISCORD_API=${discordApi} BUN_OPTIONS=--preload=/reporter.js
COPY <<'END' /reporter.js
${reporter}
END
`
	await $`docker build --tag ${tag} - < ${Buffer.from(dockerfile)}`
	try {
		await $`docker push ${tag}`
		return (await $`docker image inspect ${tag} --format ${'{{index .RepoDigests 0}}'}`.text()).trim()
	} finally {
		// Only the registry keeps it, so the daemon has to download it, as in a real node.
		await $`docker image rm ${tag}`.quiet()
	}
}

async function startApi(host: string, settings: { DATABASE_URL: string, BOT_IMAGE: string, DISCORD_OAUTH_URL: string, GOOGLE_OAUTH_URL: string }, signal: AbortSignal) {
	const probe = Bun.serve({ hostname: host, port: 0, fetch: () => new Response() })
	const { port } = probe
	await probe.stop(true)
	const url = `http://${host}:${port}`
	start('api', [process.execPath, 'index.ts'], {
		cwd: join(root, 'apps/api'),
		env: {
			...settings,
			HOST: host,
			PORT: String(port),
			PUBLIC_URL: url,
			VAULT_KEYS: `gate:${randomBytes(32).toString('base64')}`,
			CREDENTIAL_SECRET: randomBytes(32).toString('hex'),
			SIGNING_KEY: generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
			DISCORD_CLIENT_ID: 'gate-discord',
			DISCORD_CLIENT_SECRET: randomBytes(16).toString('hex'),
			GOOGLE_CLIENT_ID: 'gate-google',
			GOOGLE_CLIENT_SECRET: randomBytes(16).toString('hex'),
			ADMIN_DISCORD_ID: person.id,
			FILES_PATH: join(temporary, 'files'),
		},
	})
	await until(() => answers(url), signal)
	await $`docker exec ${database} mariadb -uroot -pgate fragment --execute ${`ALTER TABLE bots AUTO_INCREMENT = ${botId}`}`
	return url
}

/** Signs in with Discord, links Google and checks that a login with Google enters the same account. */
async function signIn(api: string, oauth: string) {
	for (const service of ['discord', 'google']) await fetch(`${oauth}/fake/people/${service}`, { method: 'POST', body: JSON.stringify(person) })
	const browser = new Browser(api)
	await browser.signIn('discord', 'login')
	await browser.signIn('google', 'link')
	const other = new Browser(api)
	await other.signIn('google', 'login')
	const [first, second] = await Promise.all([browser, other].map(item => item.query<Account>('auth.current')))
	deepStrictEqual(second, first, 'O login pelo Google abriu outra conta.')
	deepStrictEqual(first!.identities.map(({ service }) => service).sort(), ['discord', 'google'])
	return browser
}

/** The limits and the isolation that docs/rewrite/daemon.md gives to each bot, with the Free plan. */
async function checkContainer(image: string) {
	const [{ Config, HostConfig, Mounts, NetworkSettings }] = await $`docker container inspect ${instance}`.json()
	deepStrictEqual({
		image: Config.Image,
		user: Config.User,
		memory: HostConfig.Memory,
		cpu: HostConfig.NanoCpus,
		processes: HostConfig.PidsLimit,
		readOnly: HostConfig.ReadonlyRootfs,
		removedCapabilities: HostConfig.CapDrop,
		addedCapabilities: HostConfig.CapAdd,
		restart: HostConfig.RestartPolicy,
		networks: Object.keys(NetworkSettings.Networks),
		mounts: Object.fromEntries(Mounts.map((mount: { Destination: string, Type: string, Name?: string, RW: boolean }) => [mount.Destination, [mount.Type, mount.Name, mount.RW]])),
	}, {
		image,
		user: '1000:1000',
		memory: 512 * 1024 * 1024,
		cpu: 1e9,
		processes: 256,
		readOnly: true,
		removedCapabilities: ['ALL'],
		addedCapabilities: null,
		restart: { Name: 'on-failure', MaximumRetryCount: 5 },
		networks: [instance],
		mounts: { '/data': ['volume', instance, true], '/plugins': ['bind', undefined, false] },
	})
}

async function containerId() {
	return (await $`docker container inspect ${instance} --format ${'{{.Id}}'}`.nothrow().quiet().text()).trim()
}

/** Containers, network and volume of the bot, also the ones the daemon uses during an update. */
async function leftovers() {
	const lists = await Promise.all([
		$`docker ps --all --quiet --filter name=${instance}`.text(),
		$`docker network ls --quiet --filter name=${instance}`.text(),
		$`docker volume ls --quiet --filter name=${instance}`.text(),
	])
	return lists.join('')
}

/** Changes one text of a file, which has to be there. */
async function edit(path: string, before: string, after: string) {
	const content = await Bun.file(path).text()
	if (!content.includes(before)) throw new Error(`${path} não tem mais o texto ${before}`)
	await Bun.write(path, content.replace(before, () => after))
}

/** A copy, because the key goes in its folder and its files change. */
async function copyPlugin(name: string, api: string, key: string) {
	const folder = join(temporary, name)
	await cp(join(root, 'plugins', name), folder, { recursive: true })
	await Bun.write(join(folder, '.env.local'), `FRAGMENT_KEY=${key}\nFRAGMENT_API_URL=${api}\n`)
	return folder
}

/** Sends the plugin as its creator does, in the terminal. */
async function publish(folder: string) {
	const { exitCode, stdout, stderr } = await $`bun run fragment publish`.cwd(folder).nothrow().quiet()
	return { exitCode, output: `${stdout}${stderr}` }
}

/** Publishes with the CLI and approves as the administrator. */
async function release(browser: Browser, folder: string) {
	const { exitCode, output } = await publish(folder)
	if (exitCode) throw new Error(`fragment publish falhou: ${output}`)
	const [submission] = await browser.query<{ id: number }[]>('submissions.list')
	await browser.mutate('submissions.approve', { id: submission!.id })
}

/** Waits for the container whose `ready` report has exactly these plugins, in the order of their keys. */
async function waitForPlugin(expected: Ready['data']['plugins'], signal: AbortSignal) {
	await until(async () => {
		const logs = await $`docker logs ${instance}`.nothrow().quiet().text()
		const line = logs.split('\n').findLast(line => line.startsWith('{"type":"event","name":"ready"'))
		if (!line) return false
		const { plugins, failures } = ready.parse(JSON.parse(line)).data
		if (failures.length) throw new Error(`Plugin recusado pelo bot: ${JSON.stringify(failures)}`)
		return Bun.deepEquals(plugins, expected)
	}, signal)
}

async function interact(discord: string, interaction: FakeInteraction) {
	const response = await fetch(new URL('/fake/interactions', discord), { method: 'POST', body: JSON.stringify(interaction) })
	return response.json() as Promise<{ id: string }>
}

async function checkPing(discord: string, answer: string, signal: AbortSignal) {
	const { id } = await interact(discord, { kind: 'command', name: 'ping' })
	let reply: RecordedRequest | undefined
	await until(async () => {
		const requests = await fetch(new URL('/fake/requests', discord)).then(response => response.json()) as RecordedRequest[]
		reply = requests.find(({ path }) => path.startsWith(`/interactions/${id}/`))
		return reply !== undefined
	}, signal)
	const body = JSON.stringify(reply!.body)
	if (!body.includes(answer)) throw new Error(`Resposta inesperada ao /ping: ${body}`)
}

/** Runs a query in the database of the bot, inside its container. */
async function queryBot<Row>(sql: string): Promise<Row[]> {
	const script = 'console.log(JSON.stringify(new (require(\'bun:sqlite\').Database)(\'/data/bot.db\').query(process.argv[1]).all()))'
	return $`docker exec ${instance} bun -e ${script} ${sql}`.json()
}

/** Creates a panel and opens a ticket from it, as a member. */
async function openTicket(discord: string, signal: AbortSignal) {
	await interact(discord, { kind: 'command', name: 'ticket', path: ['template'] })
	let panels: { messageId: string }[] = []
	await until(async () => {
		panels = await queryBot('SELECT messageId FROM ticket_templates')
		return panels.length > 0
	}, signal)
	await interact(discord, { kind: 'button', id: '/ticket/Open', messageId: panels[0]!.messageId, permissions: '0' })
	let tickets: Ticket[] = []
	await until(async () => {
		// The claim is the last thing that the opening writes in the row.
		tickets = await queryBot('SELECT * FROM ticket_tickets WHERE claimId IS NOT NULL')
		return tickets.length > 0
	}, signal)
	const ticket = tickets[0]!
	const servers = await fetch(new URL('/fake/servers', discord)).then(response => response.json()) as FakeDiscord['servers']
	if (!servers.some(({ channels }) => channels.some(({ id }) => id === ticket.channelId))) throw new Error('O canal do ticket não existe no Discord.')
	return ticket
}

/** Only the node that has a bot with the file may download it. */
async function checkDownload(browser: Browser, api: string, file: string, nodeToken: string) {
	const sha256 = createHash('sha256').update(await Bun.file(file).bytes()).digest('hex')
	const other = await browser.mutate<{ token: string }>('nodes.create', { name: 'Other' })
	const [allowed, refused] = await Promise.all([nodeToken, other.token].map(async token => {
		const { status } = await fetch(`${api}/files/${sha256}`, { headers: { authorization: `Bearer ${token}` } })
		return status
	}))
	deepStrictEqual({ allowed, refused }, { allowed: 200, refused: 403 }, 'O download não depende do node que pede o arquivo.')
}

let image = ''
try {
	await $`cargo build --locked`.cwd(daemonFolder)
	await $`docker build --tag ${baseImage} --file apps/bot/Dockerfile .`.cwd(root)

	const signal = AbortSignal.any([interrupted.signal, AbortSignal.timeout(300_000)])
	// Address of this machine for the containers, whatever the network of each one.
	const host = (await $`docker network inspect bridge --format ${'{{(index .IPAM.Config 0).Gateway}}'}`.text()).trim()
	const oauth = await serve('oauth', 'apps/api', 'test/oauth.ts', signal)
	const discord = (await serve('discord', 'apps/bot', 'test/discord.ts', signal)).replace('127.0.0.1', host)
	const databaseUrl = await startDatabase(signal)
	image = await publishImage(discord, signal)
	const api = await startApi(host, {
		DATABASE_URL: databaseUrl,
		BOT_IMAGE: image,
		DISCORD_OAUTH_URL: `${oauth}/discord`,
		GOOGLE_OAUTH_URL: `${oauth}/google`,
	}, signal)
	const browser = await signIn(api, oauth)
	console.log('Os logins pelo Discord e pelo Google entram na mesma conta.')

	const node = await browser.mutate<{ token: string }>('nodes.create', { name: 'Gate' })
	const daemon = [join(daemonFolder, 'target/debug/fragment-daemon'), '--config-dir', join(temporary, 'config'), '--data-dir', join(temporary, 'data')]
	// With `=`, because a token may start with a hyphen.
	await $`${daemon} configure --api ${api} --token=${node.token}`
	start('daemon', [...daemon, 'run'])
	await until(async () => (await browser.query<{ online: boolean }[]>('nodes.list')).every(({ online }) => online), signal)

	const isOnline = ({ status, online }: BotState) => status === 'running' && online
	deepStrictEqual(await browser.mutate('bots.create', { name: 'Gate', token }), { id: botId })
	await browser.watch(isOnline, signal)
	await checkContainer(image)
	const identifies = await fetch(new URL('/fake/identifies', discord)).then(response => response.json()) as Identify[]
	deepStrictEqual(identifies.map(identify => identify.token), [token], 'O bot entrou no Discord com outro token.')
	console.log('O bot criado pela API está online, com os limites do plano.')

	const created = await containerId()
	await browser.mutate('bots.restart', { id: botId })
	await until(async () => ![created, ''].includes(await containerId()), signal)
	await browser.watch(isOnline, signal)
	await checkContainer(image)
	console.log('O container recriado tem os mesmos limites.')

	// As when the machine restarts: Docker does not start the container again, only the daemon does.
	await stop('daemon')
	const recreated = await containerId()
	await $`docker stop ${instance}`.quiet()
	await browser.watch(({ online }) => online === false, signal)
	start('daemon', [...daemon, 'run'])
	await browser.watch(isOnline, signal)
	deepStrictEqual(await containerId(), recreated, 'O daemon reiniciado trocou o container.')
	console.log('O bot voltou com o daemon reiniciado.')

	const { key } = await browser.mutate<{ key: string }>('keys.create', { name: 'Gate', scope: 'plugins:publish' })
	const plugin = await copyPlugin('base', api, key)
	await release(browser, plugin)
	await browser.mutate('bots.installPlugin', { id: botId, plugin: 'base', version: '1.0.0', variables: {} })
	await waitForPlugin([{ key: 'base', version: '1.0.0' }], signal)
	await browser.watch(isOnline, signal)
	await checkPing(discord, 'Pong!', signal)
	console.log('O plugin publicado pela CLI, aprovado e instalado respondeu ao /ping.')

	await checkDownload(browser, api, join(plugin, 'dist/base.js'), node.token)
	console.log('O segundo node não baixa o arquivo do plugin.')

	await edit(join(plugin, 'src/commands/ping.ts'), 'Pong!', 'Pong 2!')
	const repeated = await publish(plugin)
	if (repeated.exitCode !== 1 || !repeated.output.includes('já foi aprovada e não pode mudar')) {
		throw new Error(`A versão repetida não foi recusada: ${repeated.output}`)
	}
	console.log('A versão já aprovada não aceita outro conteúdo.')

	// The bot writes the rows of its servers again at each start, so only another one proves that the data stayed.
	const guildId = 'before-update'
	await queryBot(`INSERT INTO base_guilds VALUES ('${guildId}')`)
	await edit(join(plugin, 'package.json'), '"version": "1.0.0"', '"version": "1.1.0"')
	await release(browser, plugin)
	await browser.mutate('bots.updatePlugin', { id: botId, plugin: 'base', version: '1.1.0', variables: {} })
	await waitForPlugin([{ key: 'base', version: '1.1.0' }], signal)
	await browser.watch(isOnline, signal)
	await checkPing(discord, 'Pong 2!', signal)
	deepStrictEqual(await queryBot(`SELECT guildId FROM base_guilds WHERE guildId = '${guildId}'`), [{ guildId }], 'A atualização perdeu os dados do bot.')
	console.log('O plugin atualizado manteve os dados do bot.')

	await release(browser, await copyPlugin('tickets', api, key))
	await browser.mutate('bots.installPlugin', { id: botId, plugin: 'ticket', version: '1.0.0', variables: {} })
	const installed = [{ key: 'base', version: '1.1.0' }, { key: 'ticket', version: '1.0.0' }]
	await waitForPlugin(installed, signal)
	await browser.watch(isOnline, signal)
	const ticket = await openTicket(discord, signal)
	console.log('O ticket aberto pelo painel tem canal no Discord e linha no banco do bot.')

	const previous = await containerId()
	await browser.mutate('bots.restart', { id: botId })
	await until(async () => ![previous, ''].includes(await containerId()), signal)
	await waitForPlugin(installed, signal)
	await browser.watch(isOnline, signal)
	const ticketQuery = `SELECT * FROM ticket_tickets WHERE id = ${ticket.id}`
	deepStrictEqual(await queryBot(ticketQuery), [ticket], 'A recriação do container mudou o ticket.')
	await interact(discord, { kind: 'button', id: '/ticket/Switch', messageId: ticket.messageId, permissions: '0' })
	await until(async () => (await queryBot<Ticket>(ticketQuery))[0]?.closed === 1, signal)
	console.log('O ticket continuou igual no container recriado e fechou pela mensagem antiga.')

	await browser.mutate('bots.delete', { id: botId })
	await until(async () => !await leftovers(), signal)
	console.log('O bot excluído não deixou container, rede nem volume.')
} catch (error) {
	// An aborted wait carries the reason, the time limit or Ctrl+C, in `cause`.
	const reason = error instanceof Error ? error.cause ?? error : error
	for (const name of running.keys()) {
		const log = await Bun.file(join(temporary, `${name}.log`)).text()
		console.error(`--- ${name}\n${log.split('\n').slice(-40).join('\n')}`)
	}
	console.error(reason instanceof Error ? reason.message : reason)
	process.exitCode = 1
} finally {
	// The daemon goes first: it would create again what is removed here.
	for (const name of ['daemon', 'api', 'discord', 'oauth']) await stop(name)
	// The name is the same in every daemon of this machine, so the image tells which one is of this gate.
	const inspection = image && await $`docker ps --all --quiet --filter name=fragment-inspection --filter ancestor=${image}`.nothrow().text()
	const containers = [inspection.trim(), instance, `${instance}-next`, `${instance}-previous`, `${instance}-copy`, database, registry].filter(Boolean)
	await $`docker rm --force --volumes ${containers}`.nothrow().quiet()
	await $`docker network rm ${instance}`.nothrow().quiet()
	await $`docker volume rm ${instance}`.nothrow().quiet()
	await $`docker image rm --force ${[image, baseImage].filter(Boolean)}`.nothrow().quiet()
	await rm(temporary, { recursive: true })
}
