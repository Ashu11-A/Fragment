import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dir, '..')
const environment = 'apps/api/.env'
const daemonFolder = join(root, 'apps/daemon')
/** Seen from `apps/daemon`. Git and ESLint ignore `node_modules`, and the daemon keeps plugin files here. */
const state = '../../node_modules/.cache/fragment-daemon'
const daemon = ['cargo', 'run', '--locked', '--', '--config-dir', state, '--data-dir', state]

if (!existsSync(join(root, environment))) {
	console.error(`Falta o arquivo ${environment}. Copie apps/api/.env.example para ${environment} e troque os valores.`)
	process.exit(1)
}

const database = Bun.spawn(['docker', 'compose', '--env-file', environment, 'up', '--detach', '--wait', 'mariadb'], {
	cwd: root,
	stdout: 'inherit',
	stderr: 'inherit',
})
if (await database.exited !== 0) process.exit(1)

const processes = [
	start(['bun', 'index.ts'], join(root, 'apps/api')),
	start(['bun', 'run', '--silent', 'dev'], join(root, 'apps/dashboard')),
]
if (existsSync(join(daemonFolder, state, 'daemon.toml'))) {
	processes.push(start([...daemon, 'run'], daemonFolder))
} else {
	// Not the command of the dashboard: its address is the one of Vite, which has no /gateway.
	console.log(`
Nenhum node configurado: o daemon não foi iniciado. Crie um em Nodes, no painel, copie só o token e rode na raiz:

  (cd apps/daemon && ${daemon.join(' ')} configure --api http://localhost:3000 --token=<token>)

Depois, pare com Ctrl+C e rode bun run dev de novo.
`)
}
console.log('O login termina na porta 3000. Depois dele, volte para o endereço que o Vite mostra.')

let exitCode = 1
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
	process.on(signal, () => {
		exitCode = 0
		stop()
	})
}

// One that ends by itself, like the API with an invalid .env, ends the others.
await Promise.race(processes.map(({ exited }) => exited))
stop()
await Promise.all(processes.map(({ exited }) => exited))
process.exit(exitCode)

function start(command: string[], cwd: string) {
	// In the group of the terminal, each process would receive Ctrl+C twice.
	return Bun.spawn(command, { cwd, stdout: 'inherit', stderr: 'inherit', detached: true })
}

function stop() {
	for (const { pid, exitCode, signalCode } of processes) {
		// The whole group: `bun run` and Cargo have processes of their own.
		if (exitCode === null && signalCode === null) process.kill(-pid, 'SIGTERM')
	}
}
