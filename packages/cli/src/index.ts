#!/usr/bin/env bun
import { relative } from 'node:path'
import { parseArgs } from 'node:util'
import { build } from './build'
import { dev } from './dev'
import { migrate } from './migrate'
import { generateMigration } from './migration'
import { publish } from './publish'

const { values: { image }, positionals: [command, name] } = parseArgs({ options: { image: { type: 'string' } }, allowPositionals: true })
const folder = process.cwd()

if (command === 'build') {
	const { file, manifest } = await build(folder)
	console.log(`${manifest.key} ${manifest.version} compilado em ${relative(folder, file)}`)
	// The `setup` that ran during the inspection may have left timers active.
	process.exit()
}

if (command === 'dev') process.exit(await dev(folder, image))

if (command === 'publish') process.exit(await publish(folder))

if (command === 'migrate') {
	const files = await migrate(folder)
	console.log(files.length ? `Arquivos convertidos:\n${files.join('\n')}` : 'O plugin já está convertido.')
	process.exit()
}

if (command === 'migration' && name) {
	const file = await generateMigration(folder, name)
	console.log(file ? `Migration criada em ${relative(folder, file)}` : 'As migrations já criam todas as tabelas das entidades.')
	process.exit()
}

console.error('Uso: fragment build | dev [--image <imagem>] | publish | migrate | migration <nome>')
process.exit(1)
