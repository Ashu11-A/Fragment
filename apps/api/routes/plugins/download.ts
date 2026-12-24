import type { FastifyInstance } from 'fastify'
import { Node } from '../../src/database/entity/Node'
import { hash } from '../../src/services/accounts'
import { registry } from '../../src/services/registry'

/** Plugin files, only for the nodes. */
export async function download(app: FastifyInstance) {
	app.get<{ Params: { sha256: string } }>('/files/:sha256', async ({ headers, params }, reply) => {
		const token = headers.authorization?.replace(/^Bearer /i, '')
		const node = token && await Node.findOneBy({ tokenHash: hash(token) })
		if (!node) return reply.code(401).send({ message: 'O token deste node não é válido.' })
		const content = await registry.download(node.id, params.sha256)
		if (!content) return reply.code(403).send({ message: 'Nenhum bot deste node usa este arquivo.' })
		return reply.type('text/javascript').send(content)
	})
}
