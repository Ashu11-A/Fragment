import { dirname, relative, resolve } from 'node:path'
import js from '@eslint/js'
import stylistic from '@stylistic/eslint-plugin'
import tseslint from 'typescript-eslint'

const root = import.meta.dirname
const apps = ['api', 'bot', 'daemon', 'dashboard']
const pluginImports = /^(@fragment\/plugin-sdk(\/.*)?|discord\.js|typeorm)$/

const workspaceOf = path => relative(root, path).split('/').slice(0, 2).join('/')
const isType = node => node.type === 'TSImportType'
	|| node.importKind === 'type'
	|| node.exportKind === 'type'
	|| (node.specifiers?.length > 0 && node.specifiers.every(item => item.importKind === 'type' || item.exportKind === 'type'))

const boundaries = {
	meta: {
		messages: {
			app: 'Um app não importa outro. Use packages/protocol.',
			path: 'Não saia do workspace por caminho relativo. Importe o pacote pelo nome.',
			plugin: 'Plugins importam só @fragment/plugin-sdk, discord.js e typeorm.',
		},
	},
	create(context) {
		const owner = workspaceOf(context.filename)
		const isTest = relative(root, context.filename).split('/')[2] === 'test'
		const check = (node, source) => {
			if (typeof source?.value !== 'string') return
			const name = source.value
			if (/^\.{0,2}(\/|$)/.test(name)) {
				const target = workspaceOf(resolve(dirname(context.filename), name))
				if (target !== owner) context.report({ node, messageId: 'path' })
				return
			}
			const app = apps.find(item => name === `@fragment/${item}` || name.startsWith(`@fragment/${item}/`))
			const isRouterType = owner === 'apps/dashboard' && app === 'api' && isType(node)
			if (app && owner !== `apps/${app}` && !isRouterType) context.report({ node, messageId: 'app' })
			else if (owner.startsWith('plugins/') && !pluginImports.test(name) && !(isTest && name === 'bun:test')) context.report({ node, messageId: 'plugin' })
		}
		return {
			ImportDeclaration: node => check(node, node.source),
			ExportNamedDeclaration: node => check(node, node.source),
			ExportAllDeclaration: node => check(node, node.source),
			ImportExpression: node => check(node, node.source),
			TSImportType: node => check(node, node.source),
			TSExternalModuleReference: node => check(node, node.expression),
		}
	},
}
const environment = [
	'MemberExpression:matches([object.name=/^(process|Bun)$/], [object.property.name=/^(process|Bun)$/], [object.type="MetaProperty"]):matches([property.name="env"], [property.value="env"])',
	'VariableDeclarator[init.name=/^(process|Bun)$/] > ObjectPattern > Property[key.name="env"]',
	'ImportDeclaration[source.value=/^(node:)?process$/]',
	'ImportDeclaration[source.value="bun"] > ImportSpecifier[imported.name="env"]',
].map(selector => ({ selector, message: 'Leia variáveis de ambiente só em src/config.ts.' }))

export default tseslint.config(
	{ ignores: ['**/dist/**', '**/target/**', '**/node_modules/**'] },
	js.configs.recommended,
	...tseslint.configs.recommended,
	{
		files: ['**/*.{js,ts,tsx,mts,cts}'],
		plugins: { '@stylistic': stylistic, fragment: { rules: { boundaries } } },
		languageOptions: { globals: { process: 'readonly', Bun: 'readonly', console: 'readonly' } },
		rules: {
			'@stylistic/indent': ['error', 'tab'],
			'@stylistic/semi': ['error', 'never'],
			'@stylistic/quotes': ['error', 'single', { avoidEscape: true }],
			'@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
			'fragment/boundaries': 'error',
			'no-restricted-syntax': ['error', ...environment],
		},
	},
	{
		files: ['apps/*/src/config.ts'],
		rules: { 'no-restricted-syntax': 'off' },
	},
)
