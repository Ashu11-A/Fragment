import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { variableName, type PluginEnv } from '@fragment/plugin-sdk'
import { variable, type VariableInput } from '@fragment/protocol/manifest'
import type { Config } from './types/config'

/** The variables as given by the user, without the defaults of the plugins. */
const environment = { ...process.env }

/** Local mode, the only one until the bot can connect to the API. */
export function readConfig(): Config {
	const { values } = parseArgs({ options: { plugins: { type: 'string' }, data: { type: 'string' }, dev: { type: 'boolean', default: false } } })
	const { env } = process
	if (env.FRAGMENT_CREDENTIAL !== undefined) {
		throw new Error('FRAGMENT_CREDENTIAL está definida, mas esta versão do bot ainda não se conecta à API. Remova a variável para usar o modo local.')
	}
	if (!env.DISCORD_TOKEN) throw new Error('Defina DISCORD_TOKEN com o token do bot no Discord.')
	return {
		pluginsFolder: resolve(values.plugins ?? env.FRAGMENT_PLUGINS_DIR ?? '/plugins'),
		dataFolder: resolve(values.data ?? env.FRAGMENT_DATA_DIR ?? '/data'),
		language: env.FRAGMENT_LANGUAGE ?? 'pt-BR',
		token: env.DISCORD_TOKEN,
		dev: values.dev,
		discordApi: env.FRAGMENT_DISCORD_API,
	}
}

/** Values of the variables of one plugin. The defaults also go to the environment, where 1.x plugins read them. */
export function readVariables(key: string, envs: readonly VariableInput[]): PluginEnv {
	return Object.fromEntries(envs.map(input => {
		const { name, required, default: fallback } = variable.parse(input)
		const fullName = variableName(key, name)
		const value = environment[fullName] || fallback || undefined
		if (required && !value) throw new Error(`Defina a variável ${fullName}.`)
		if (value) process.env[fullName] = value
		return [name, value]
	}))
}
