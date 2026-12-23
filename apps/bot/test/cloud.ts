import { deepStrictEqual } from 'node:assert'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { closeSync, openSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { $ } from 'bun'
import { token, type Identify } from './discord'

type Service = 'discord' | 'google'
type Account = { id: number, identities: { service: Service }[] }
type BotState = { status: string | null, statusReason: string | null, online: boolean }

const root = resolve(import.meta.dir, '../../..')
const daemonFolder = join(root, 'apps/daemon')
const database = `fragment-cloud-db-${process.pid}`
const registry = `fragment-cloud-registry-${process.pid}`
const baseImage = `fragment-bot:cloud-${process.pid}`
/** The names in Docker come from the id. A bot of another API on this machine, which starts at 1, must not have the same. */
const botId = 1_000_000 + process.pid
const instance = `fragment-bot-${botId}`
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
	await $`docker build --tag ${tag} - < ${Buffer.from(`FROM ${baseImage}\nENV FRAGMENT_DISCORD_API=${discordApi}\n`)}`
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

let image = ''
try {
	await $`cargo build --locked`.cwd(daemonFolder)
	await $`docker build --tag ${baseImage} --file apps/bot/Dockerfile .`.cwd(root)

	const signal = AbortSignal.any([interrupted.signal, AbortSignal.timeout(180_000)])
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
	await $`${daemon} configure --api ${api} --token ${node.token}`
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
	const containers = [instance, `${instance}-next`, `${instance}-previous`, `${instance}-copy`, database, registry]
	await $`docker rm --force --volumes ${containers}`.nothrow().quiet()
	await $`docker network rm ${instance}`.nothrow().quiet()
	await $`docker volume rm ${instance}`.nothrow().quiet()
	await $`docker image rm --force ${[image, baseImage].filter(Boolean)}`.nothrow().quiet()
	await rm(temporary, { recursive: true })
}
