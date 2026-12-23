import { z } from 'zod'
import { apiToDaemon, daemonToApi, methods } from '../src/daemon'

const schema = z.toJSONSchema(z.object({
	apiToDaemon,
	daemonToApi,
	helloResult: methods.hello.result,
	manifest: methods['plugin.inspect'].result,
}), { target: 'draft-07' })
const { $schema, definitions } = schema
await Bun.write(new URL('../schema/daemon.json', import.meta.url), `${JSON.stringify({ $schema, definitions }, null, '\t')}\n`)
