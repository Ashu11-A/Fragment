import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { variableName, type PluginEnv } from '@fragment/plugin-sdk'
import type { Settings } from '@fragment/protocol/bot'
import { variable, type VariableInput } from '@fragment/protocol/manifest'
import type { ApiAccess, Config } from './types/config'

/** The variables as given by the user, without the defaults of the plugins. */
const environment = { ...process.env }

/** With `FRAGMENT_CREDENTIAL`, the token, the language and the variables come from the API. Without it, from the environment. */
export function readConfig(): Config {
	const { values } = parseArgs({ options: { plugins: { type: 'string' }, data: { type: 'string' }, dev: { type: 'boolean', default: false } } })
	const { env } = process
	const api = readAccess()
	if (!api && !env.DISCORD_TOKEN) throw new Error('Defina DISCORD_TOKEN com o token do bot no Discord.')
	return {
		pluginsFolder: resolve(values.plugins ?? env.FRAGMENT_PLUGINS_DIR ?? '/plugins'),
		dataFolder: resolve(values.data ?? env.FRAGMENT_DATA_DIR ?? '/data'),
		language: env.FRAGMENT_LANGUAGE ?? 'pt-BR',
		token: api ? undefined : env.DISCORD_TOKEN,
		api,
		dev: values.dev,
		discordApi: env.FRAGMENT_DISCORD_API,
	}
}

function readAccess(): ApiAccess | undefined {
	const { FRAGMENT_CREDENTIAL: credential, FRAGMENT_API_URL: address } = process.env
	if (credential === undefined) return
	if (!address) throw new Error('Defina FRAGMENT_API_URL com o endereço da API.')
	return { url: new URL('/gateway/bot', address.replace(/^http/, 'ws')).href, credential }
}

/** Values of the variables of one plugin, from `variables` or, in local mode, from the environment. The values and the defaults also go to the environment, where 1.x plugins read them. */
export function readVariables(key: string, envs: readonly VariableInput[], variables?: Settings['variables']): PluginEnv {
	return Object.fromEntries(envs.map(input => {
		const { name, required, default: fallback } = variable.parse(input)
		const fullName = variableName(key, name)
		const value = (variables ? variables[key]?.[name] : environment[fullName]) || fallback || undefined
		if (required && !value) throw new Error(`Defina a variável ${fullName}.`)
		if (value) process.env[fullName] = value
		else if (variables) delete process.env[fullName]
		return [name, value]
	}))
}
