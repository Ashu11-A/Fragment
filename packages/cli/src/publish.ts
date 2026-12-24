import { basename, join } from 'node:path'
import { parseEnv } from 'node:util'
import { build } from './build'
import type { Submission } from './types/plugin'

/** The files that Bun loads in `fragment dev`, in the same order: the last one wins. */
const envFiles = ['.env', '.env.development', '.env.local']

const statusNames: Record<Submission['status'], string> = {
	pending: 'em análise',
	approved: 'aprovada',
	refused: 'recusada',
	withdrawn: 'retirada',
}

/** Builds the plugin in `folder`, sends it to the review and returns the exit code. */
export async function publish(folder: string) {
	const { FRAGMENT_KEY: key, FRAGMENT_API_URL: address } = await readEnv(folder)
	if (!key || !address) {
		const missing = [!key && 'FRAGMENT_KEY', !address && 'FRAGMENT_API_URL'].filter(Boolean).join(' e ')
		console.error(`Defina ${missing} no .env do plugin. Um valor definido só no terminal não é lido.`)
		return 1
	}

	let file: string
	try {
		({ file } = await build(folder))
	} catch (error) {
		console.error('A compilação falhou. O plugin não foi enviado.')
		console.error(error)
		return 1
	}

	const form = new FormData()
	form.set('file', Bun.file(file), basename(file))
	let response: Response
	try {
		response = await fetch(new URL('/publish/plugins', address), { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: form })
	} catch {
		// Without the error, which shows the key when the header is invalid.
		console.error(`Não foi possível enviar o plugin para ${address}. Confira FRAGMENT_API_URL e FRAGMENT_KEY e veja se a API está no ar.`)
		return 1
	}

	// A proxy or another site in the address answers with HTML.
	const answer = await response.json().catch(() => null) as Partial<Submission & { message: string }> | null
	if (!response.ok || !answer?.status) {
		console.error(`O plugin não foi enviado. ${answer?.message ?? `${address} respondeu ${response.status} sem o formato da API do Fragment. Confira FRAGMENT_API_URL.`}`)
		return 1
	}
	console.log(`${answer.key} ${answer.version} enviado. Situação: ${statusNames[answer.status]}`)
	return 0
}

async function readEnv(folder: string) {
	const values: NodeJS.Dict<string> = {}
	for (const name of envFiles) {
		const file = Bun.file(join(folder, name))
		if (await file.exists()) Object.assign(values, parseEnv(await file.text()))
	}
	return values
}
