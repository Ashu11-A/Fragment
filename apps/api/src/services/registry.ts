import { createHash, sign } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Manifest } from '@fragment/protocol/manifest'
import { TRPCError } from '@trpc/server'
import { In, type EntityManager } from 'typeorm'
import { config } from '../config'
import { dataSource } from '../database/datasource'
import { Bot } from '../database/entity/Bot'
import { BotPlugin } from '../database/entity/BotPlugin'
import { File } from '../database/entity/File'
import { Plugin } from '../database/entity/Plugin'
import { PluginRelease } from '../database/entity/PluginRelease'
import { Runtime } from '../database/entity/Runtime'
import { Setting } from '../database/entity/Setting'
import type { User } from '../database/entity/User'
import { releaseVersion } from '../schemas/plugin'
import type { Inspection } from '../types/plugin'
import { entitlements } from './entitlements'
import { fleet } from './fleet'
import { vault } from './vault'

/** Plugin files and versions: submission, review, signature, withdrawal, download and installation in the bots. */
class Registry {
	private readonly inspections = new Set<Inspection>()

	/** Saves a file for the review. Only the file itself says which plugin and version it is. */
	async submit(userId: number, content: Buffer) {
		const sha256 = createHash('sha256').update(content).digest('hex')
		const manifest = await this.inspect(sha256, content)
		if (!releaseVersion.safeParse(manifest.version).success) {
			throw new TRPCError({ code: 'UNPROCESSABLE_CONTENT', message: 'A versão do plugin precisa ter o formato 1.2.3 e no máximo 64 caracteres.' })
		}
		// Each query has to see what another submission saved while this one waited for the lock.
		return dataSource.transaction('READ COMMITTED', async manager => {
			const plugin = await this.claimPlugin(manager, manifest.key, userId)
			await this.clearVersion(manager, plugin, manifest.version)
			await this.store(sha256, content)
			await manager.createQueryBuilder().insert().into(File).values({ sha256, size: content.length }).orIgnore().execute()
			const { version, status } = await manager.save(PluginRelease, { pluginId: plugin.id, version: manifest.version, manifest, sha256, status: 'pending' })
			return { key: plugin.key, version, status }
		})
	}

	/** Signs and publishes a submission. The content of a row never changes, so the signed file is the reviewed one. */
	async approve(id: number) {
		const release = await PluginRelease.findOne({ where: { id }, relations: { plugin: true } })
		if (!release) throw notPending()
		const text = `${release.plugin.key}\n${release.version}\n${release.sha256}`
		const signature = sign(null, Buffer.from(text), config.signingKey).toString('base64')
		const { affected } = await PluginRelease.update({ id, status: 'pending' }, { status: 'approved', signature })
		if (!affected) throw notPending()
	}

	async refuse(id: number, reason: string) {
		const { affected } = await PluginRelease.update({ id, status: 'pending' }, { status: 'refused', reason })
		if (!affected) throw notPending()
	}

	/** Stops the new use of a version. The bots that have it keep it. */
	async withdraw(user: User, key: string, version: string) {
		const release = await PluginRelease.findOne({ where: { version, status: 'approved', plugin: { key } }, relations: { plugin: true } })
		if (!release) throw new TRPCError({ code: 'NOT_FOUND', message: 'Versão publicada não encontrada.' })
		if (release.plugin.userId !== user.id && !user.admin) {
			throw new TRPCError({ code: 'FORBIDDEN', message: 'Só o criador do plugin ou um administrador pode retirar uma versão.' })
		}
		await PluginRelease.update(release.id, { status: 'withdrawn' })
	}

	/** Content of a file for a node, or null when it has no right to it: no bot there uses it and no inspection there is open. */
	async download(nodeId: number, sha256: string) {
		for (const inspection of this.inspections) {
			if (inspection.nodeId === nodeId && inspection.sha256 === sha256) return inspection.content
		}
		const isUsed = await BotPlugin.existsBy({ release: { sha256 }, bot: { nodeId } })
		return isUsed ? readFile(join(config.filesPath, sha256)) : null
	}

	/** Plugins of a bot, for its owner. */
	async installed(botId: number) {
		const plugins = await BotPlugin.find({ where: { botId }, relations: { plugin: true, release: true }, order: { plugin: { key: 'ASC' } } })
		const published = await PluginRelease.find({
			where: { pluginId: In(plugins.map(({ pluginId }) => pluginId)), status: 'approved' },
			select: { id: true, pluginId: true, version: true },
		})
		return plugins.map(({ pluginId, plugin: { key }, release: { version, status, manifest }, failure }) => {
			const [newest] = sortReleases(published.filter(release => release.pluginId === pluginId))
			const newerVersion = newest && isNewer(newest.version, version) ? newest.version : null
			return { key, version, newerVersion, withdrawn: status === 'withdrawn', failure, envs: manifest.envs }
		})
	}

	async install(bot: Bot, key: string, version: string, variables: Record<string, string>) {
		await this.changePlugins(bot.id, async (manager, installed) => {
			if (installed.some(({ plugin }) => plugin.key === key)) throw new TRPCError({ code: 'CONFLICT', message: `O plugin "${key}" já está neste bot.` })
			const release = await this.findNewest(manager, key)
			if (!release) throw new TRPCError({ code: 'NOT_FOUND', message: 'Plugin não encontrado.' })
			await entitlements.claimPlugin(manager, bot, await manager.findOneByOrFail(Plugin, { key }))
			checkVersion(release, key, version)
			await this.prepare(manager, bot.id, release, installed, variables)
			await manager.insert(BotPlugin, { botId: bot.id, pluginId: release.pluginId, releaseId: release.id })
		})
	}

	/** Changes to the newest published version. The confirmed one stays saved until the new one starts. */
	async update(botId: number, key: string, version: string, variables: Record<string, string>) {
		await this.changePlugins(botId, async (manager, installed) => {
			const current = findInstalled(installed, key)
			const release = await this.findNewest(manager, key, current.release.version)
			if (!release) throw new TRPCError({ code: 'CONFLICT', message: `O plugin "${key}" já está na versão mais nova.` })
			checkVersion(release, key, version)
			await this.prepare(manager, botId, release, installed.filter(plugin => plugin !== current), variables)
			await manager.update(BotPlugin, current.id, { releaseId: release.id, failure: null })
		})
	}

	async remove(botId: number, key: string) {
		await this.changePlugins(botId, async (manager, installed) => {
			const current = findInstalled(installed, key)
			checkDependencies(installed.filter(plugin => plugin !== current).map(({ release }) => release.manifest), key)
			await manager.delete(BotPlugin, current.id)
		})
	}

	/** Takes a plugin out of the bots of an account that lost the right to it, also when another plugin depends on it. Returns the bots, which receive the change after the commit. */
	async revoke(manager: EntityManager, userId: number, pluginId: number) {
		const installed = await manager.findBy(BotPlugin, { pluginId, bot: { userId } })
		await manager.delete(BotPlugin, { id: In(installed.map(({ id }) => id)) })
		return installed.map(({ botId }) => botId)
	}

	async saveVariable(botId: number, key: string, name: string, value: string) {
		const installed = await BotPlugin.find({ where: { botId }, relations: { plugin: true, release: true } })
		const { release } = findInstalled(installed, key)
		await Setting.upsert(toSetting(botId, release.manifest, name, value), ['botId', 'plugin', 'name'])
	}

	/** Saves a change in the plugins of a bot with its new generation, and sends it to the node. */
	private async changePlugins(botId: number, edit: (manager: EntityManager, installed: BotPlugin[]) => Promise<void>) {
		// Each query has to see what another change saved while this one waited for the lock.
		await dataSource.transaction('READ COMMITTED', async manager => {
			const bot = await manager.findOneBy(Bot, { id: botId })
			if (!bot) throw new TRPCError({ code: 'NOT_FOUND', message: 'Bot não encontrado.' })
			// The account goes first, as in every change of plan or purchase: the other order could end in a deadlock.
			await entitlements.lockPlan(manager, bot.userId)
			// Also locks the bot: its plugins change one request at a time.
			await manager.update(Bot, botId, { generation: () => 'generation + 1' })
			await edit(manager, await manager.find(BotPlugin, { where: { botId }, relations: { plugin: true, release: true } }))
		})
		await fleet.apply(botId)
	}

	/** The newest published version, only above `current` when there is one. Null when there is none, and refused when all of them were withdrawn. */
	private async findNewest(manager: EntityManager, key: string, current?: string) {
		const known = await manager.find(PluginRelease, { where: { plugin: { key }, status: In(['approved', 'withdrawn']) } })
		const releases = sortReleases(known).filter(({ version }) => !current || isNewer(version, current))
		const newest = releases.find(({ status }) => status === 'approved')
		if (newest) return newest
		const [withdrawn] = releases
		if (!withdrawn) return null
		throw new TRPCError({ code: 'PRECONDITION_FAILED', message: `A versão ${withdrawn.version} do plugin "${key}" foi retirada e não pode mais ser instalada.` })
	}

	/** Refuses a version that cannot run in the bot beside the other plugins, and saves its variables. */
	private async prepare(manager: EntityManager, botId: number, { manifest }: PluginRelease, others: BotPlugin[], variables: Record<string, string>) {
		const { key, version, sdk: range } = manifest
		const { runtime } = await manager.findOneOrFail(Bot, { where: { id: botId }, relations: { runtime: true } })
		const { sdk } = runtime ?? await manager.findOneByOrFail(Runtime, { promoted: true })
		if (!Bun.semver.satisfies(sdk, range)) {
			throw new TRPCError({ code: 'PRECONDITION_FAILED', message: `O plugin "${key}" ${version} precisa do SDK ${range}, mas a versão atual do bot tem o ${sdk}.` })
		}
		checkDependencies([manifest, ...others.map(({ release }) => release.manifest)], key)
		await this.saveVariables(manager, botId, manifest, variables)
	}

	private async saveVariables(manager: EntityManager, botId: number, manifest: Manifest, variables: Record<string, string>) {
		const saved = await manager.findBy(Setting, { botId, plugin: manifest.key })
		// A value saved in the open by a version that did not treat it as secret.
		const exposed = saved.filter(({ name, secret }) => !secret && manifest.envs.some(env => env.name === name && env.type === 'secret'))
		const values = { ...Object.fromEntries(exposed.map(({ name, value }) => [name, value])), ...variables }
		const settings = Object.entries(values).map(([name, value]) => toSetting(botId, manifest, name, value))
		const filled = new Map([...saved, ...settings].map(({ name, value }) => [name, value]))
		// The bot also takes an empty text as no value.
		const missing = manifest.envs.find(env => env.required && !env.default && !filled.get(env.name))
		if (missing) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: `Preencha a variável ${missing.name}, que o plugin "${manifest.key}" exige.` })
		if (settings.length) await manager.upsert(Setting, settings, ['botId', 'plugin', 'name'])
	}

	private async inspect(sha256: string, content: Buffer): Promise<Manifest> {
		const inspection = { nodeId: await fleet.chooseInspector(), sha256, content }
		this.inspections.add(inspection)
		try {
			return await fleet.inspect(inspection.nodeId, sha256)
		} finally {
			this.inspections.delete(inspection)
		}
	}

	/** Locks the plugin until the end of the transaction. The key belongs to who sent it first. */
	private async claimPlugin(manager: EntityManager, key: string, userId: number) {
		// The update that changes nothing locks the row. Ignoring the repeated key would only share it, and two submissions would end in a deadlock.
		await manager.createQueryBuilder().insert().into(Plugin).values({ key, userId }).orUpdate(['key']).execute()
		const plugin = await manager.findOneByOrFail(Plugin, { key })
		if (plugin.userId === userId) return plugin
		throw new TRPCError({ code: 'FORBIDDEN', message: `O plugin "${key}" pertence a outro criador.` })
	}

	/** Refuses a version that was already published, and any one while another waits for the review. */
	private async clearVersion(manager: EntityManager, { id: pluginId, key }: Plugin, version: string) {
		const releases = await manager.find(PluginRelease, { where: { pluginId }, select: { id: true, version: true, status: true } })
		const known = releases.find(release => release.version === version)
		if (known?.status === 'approved' || known?.status === 'withdrawn') {
			throw new TRPCError({ code: 'CONFLICT', message: `A versão ${version} do plugin "${key}" já foi aprovada e não pode mudar. Envie com outro número de versão.` })
		}
		const pending = releases.find(({ status }) => status === 'pending')
		if (pending) {
			throw new TRPCError({ code: 'CONFLICT', message: `A versão ${pending.version} do plugin "${key}" ainda está em análise. Espere o resultado para enviar outra.` })
		}
		// A new row, and not the refused one: an old review screen would approve by its id a content that it does not show.
		if (known) await manager.delete(PluginRelease, known.id)
	}

	/** The name appears only with the whole content. */
	private async store(sha256: string, content: Buffer) {
		const path = join(config.filesPath, sha256)
		await mkdir(config.filesPath, { recursive: true })
		await writeFile(`${path}.tmp`, content)
		await rename(`${path}.tmp`, path)
	}
}

function notPending() {
	return new TRPCError({ code: 'CONFLICT', message: 'Este envio não está mais em análise. Atualize a lista.' })
}

function findInstalled(installed: BotPlugin[], key: string) {
	const found = installed.find(({ plugin }) => plugin.key === key)
	if (found) return found
	throw new TRPCError({ code: 'NOT_FOUND', message: `O plugin "${key}" não está neste bot.` })
}

/** Refuses a version other than the one the owner confirmed: another may have been published or withdrawn since then. */
function checkVersion({ version }: PluginRelease, key: string, confirmed: string) {
	if (version === confirmed) return
	throw new TRPCError({ code: 'CONFLICT', message: `A versão mais nova do plugin "${key}" mudou da ${confirmed} para a ${version}. Recarregue a página e confira a versão nova antes de confirmar.` })
}

/** Refuses a set of plugins in which the changed one misses a dependency, or is one that no longer serves. */
function checkDependencies(manifests: Manifest[], changed: string) {
	const versions = new Map(manifests.map(({ key, version }) => [key, version]))
	for (const { key, dependencies } of manifests) {
		for (const [dependency, range] of Object.entries(dependencies)) {
			if (key !== changed && dependency !== changed) continue
			const version = versions.get(dependency)
			if (version && Bun.semver.satisfies(version, range)) continue
			const problem = version ? `mas a deste bot seria a ${version}` : 'que não estaria neste bot'
			throw new TRPCError({ code: 'PRECONDITION_FAILED', message: `O plugin "${key}" precisa do plugin "${dependency}" na versão ${range}, ${problem}.` })
		}
	}
}

/** Only the manifest says whether a value is secret. */
function toSetting(botId: number, { key, envs }: Manifest, name: string, value: string) {
	const env = envs.find(item => item.name === name)
	if (!env) throw new TRPCError({ code: 'BAD_REQUEST', message: `O plugin "${key}" não tem a variável "${name}".` })
	const secret = env.type === 'secret'
	return { botId, plugin: key, name, secret, value: secret ? vault.encrypt(value) : value }
}

function isNewer(version: string, current: string) {
	return Bun.semver.order(version, current) > 0
}

/** The newest version first. */
export function sortReleases<Release extends Pick<PluginRelease, 'version'>>(releases: Release[]) {
	return releases.toSorted((a, b) => Bun.semver.order(b.version, a.version))
}

export const registry = new Registry()
