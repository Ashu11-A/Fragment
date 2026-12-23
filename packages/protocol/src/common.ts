import { z } from 'zod'

export const PROTOCOL_VERSION = 1
export const MAX_MESSAGE_BYTES = 1024 * 1024
export const HELLO_TIMEOUT_MS = 10_000

export const id = z.int().positive()
export const text = z.string().min(1)
export const sha256 = z.string().regex(/^[0-9a-f]{64}$/)
export const pluginKey = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(64)

export const protocolError = z.strictObject({
	code: z.enum(['unauthorized', 'unsupported_version', 'invalid_message', 'not_found', 'failed']),
	message: text,
}).meta({ id: 'ProtocolError' })

export const success = z.strictObject({ type: z.literal('response'), id: text, result: z.unknown() }).meta({ id: 'Success' })
export const failure = z.strictObject({ type: z.literal('response'), id: text, error: protocolError }).meta({ id: 'Failure' })

/** Um método: a mensagem do pedido e o formato do resultado devolvido em `Success`. */
export function method<M extends string, P extends z.ZodType, R extends z.ZodType>(id: string, name: M, params: P, result: R) {
	const request = z.strictObject({ type: z.literal('request'), id: text, method: z.literal(name), params }).meta({ id })
	return { request, result }
}

export function event<N extends string, D extends z.ZodType>(name: N, data: D) {
	return z.strictObject({ type: z.literal('event'), name: z.literal(name), data })
}
