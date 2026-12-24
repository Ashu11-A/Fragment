import { z } from 'zod'
import { event, failure, id, method, pluginKey, sha256, success, text } from './common'
import { manifest } from './manifest'

export * from './common'

const image = z.string().regex(/@sha256:[0-9a-f]{64}$/)

/**
 * Plugin signature: Ed25519 over the UTF-8 bytes of `<key>\n<version>\n<sha256>`, without a final line break.
 * `sha256` is the lowercase hexadecimal text, as in the message.
 * `signature` (64 bytes) and each of `publicKeys` (raw 32-byte key, without DER or PEM) are in base64.
 */
export const instanceSpec = z.strictObject({
	botId: id,
	generation: id,
	state: z.enum(['running', 'stopped']),
	image,
	memoryMb: id,
	cpu: z.number().positive(),
	credential: text,
	plugins: z.array(z.strictObject({
		key: pluginKey,
		version: text,
		sha256,
		signature: text,
		url: text,
	}).meta({ id: 'PluginArtifact' })),
}).meta({ id: 'InstanceSpec' })

const helloResult = z.strictObject({
	instances: z.array(instanceSpec),
	publicKeys: z.array(text).min(1),
}).meta({ id: 'HelloResult' })

export const methods = {
	'hello': method('Hello', 'hello', z.strictObject({
		protocolVersion: id,
		daemonVersion: text,
		credential: text,
		memoryMb: id,
		cpu: z.number().positive(),
	}).meta({ id: 'HelloParams' }), helloResult),
	'instance.apply': method('Apply', 'instance.apply', instanceSpec, z.null()),
	'instance.remove': method('Remove', 'instance.remove', z.strictObject({
		botId: id,
		deleteData: z.boolean(),
	}).meta({ id: 'RemoveParams' }), z.null()),
	'plugin.inspect': method('Inspect', 'plugin.inspect', z.strictObject({
		image,
		url: text,
		sha256,
	}).meta({ id: 'InspectParams' }), manifest),
}

const status = event('instance.status', z.strictObject({
	botId: id,
	generation: id,
	state: z.enum(['pulling', 'starting', 'running', 'stopped', 'failed']),
	reason: z.string().nullable(),
}).meta({ id: 'InstanceStatus' })).meta({ id: 'StatusEvent' })
const stats = event('instance.stats', z.strictObject({
	botId: id,
	cpuPercent: z.number().nonnegative(),
	memoryMb: z.number().nonnegative(),
}).meta({ id: 'InstanceStats' })).meta({ id: 'StatsEvent' })
const log = event('instance.log', z.strictObject({
	botId: id,
	lines: z.array(z.strictObject({
		at: z.iso.datetime(),
		stream: z.enum(['stdout', 'stderr']),
		text: z.string(),
	}).meta({ id: 'LogLine' })).min(1),
}).meta({ id: 'InstanceLog' })).meta({ id: 'LogEvent' })

const ready = event('instance.ready', z.strictObject({
	botId: id,
	generation: id,
}).meta({ id: 'InstanceReady' })).meta({ id: 'ReadyEvent' })

export const daemonToApi = z.union([methods.hello.request, status, stats, log, success, failure]).meta({ id: 'DaemonToApi' })
export const apiToDaemon = z.union([
	methods['instance.apply'].request,
	methods['instance.remove'].request,
	methods['plugin.inspect'].request,
	ready,
	success,
	failure,
]).meta({ id: 'ApiToDaemon' })

export type InstanceSpec = z.infer<typeof instanceSpec>
export type HelloResult = z.infer<typeof helloResult>
export type DaemonToApi = z.infer<typeof daemonToApi>
export type ApiToDaemon = z.infer<typeof apiToDaemon>
