import { rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import ts from 'typescript'
import type { Edit } from './types/edit'

const SDK = '@fragment/plugin-sdk'
const SDK_RANGE = '^2.0.0'
/** 1.x packages that became the SDK. */
const REPLACED = /^(database|discord|plugin)(\/|$)/
/** The SDK loads `reflect-metadata`, and `sdk` takes the place of the version of the core. */
const REMOVED = /^reflect-metadata$|\/core\/package\.json$/
/** These options only served the project references to the 1.x packages. */
const OLD_OPTIONS = ['composite', 'declarationDir', 'emitDeclarationOnly', 'outDir', 'rootDir']

/** Converts the 1.x plugin in `folder` and returns the paths it changed or deleted. */
export async function migrate(folder: string) {
	const changed: string[] = []
	for (const file of await Array.fromAsync(new Bun.Glob('src/**/*.{ts,js}').scan(folder))) {
		const path = join(folder, file)
		const code = await Bun.file(path).text()
		const converted = isGenerated(file) ? undefined : convertSource(folder, path, code)
		if (converted === code) continue
		if (converted === undefined) await rm(path)
		else await Bun.write(path, converted)
		changed.push(file)
	}
	for (const [file, convert] of [['package.json', convertPackage], ['tsconfig.json', convertConfig]] as const) {
		const path = join(folder, file)
		const code = await Bun.file(path).text()
		const converted = convert(code)
		if (converted === code) continue
		await Bun.write(path, converted)
		changed.push(file)
	}
	return changed.sort()
}

/** The 1.x build wrote this file; `fragment build` registers the folders without it. */
function isGenerated(file: string) {
	return /^src\/register\.[jt]s$/.test(file)
}

/** Returns `undefined` for the 1.x build script, which `fragment build` replaces. */
function convertSource(folder: string, path: string, code: string) {
	const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true)
	const imports = source.statements.filter(ts.isImportDeclaration)
	if (imports.some(item => moduleOf(item) === 'build')) return

	const edits: Edit[] = []
	const kept = new Set<string>()
	const removed = new Set<ts.Node>()
	let register: string | undefined
	for (const item of imports) {
		const name = moduleOf(item)
		const isRegister = resolve(dirname(path), name) === join(folder, 'src/register.js')
		if (isRegister) register = item.importClause?.getText(source).replace(/[{}\s]/g, '')
		// Two packages became one, so two equal imports can remain.
		const result = item.getText(source).replace(item.moduleSpecifier.getText(source), sdkName(name))
		if (isRegister || REMOVED.test(name) || kept.has(result)) removed.add(item)
		else kept.add(result)
	}

	const visit = (node: ts.Node) => {
		if (removed.has(node) || (register && ts.isExpressionStatement(node) && isCallOf(node.expression, register))) {
			edits.push(removal(node, source))
			return
		}
		if (ts.isStringLiteral(node) && isModuleName(node) && REPLACED.test(node.text)) {
			edits.push({ start: node.getStart(source), end: node.end, text: sdkName(node.text) })
		}
		if (ts.isPropertyAssignment(node) && isPluginOption(node, 'dependencies')) edits.push(convertDependencies(node, source))
		else ts.forEachChild(node, visit)
	}
	visit(source)
	return edits.length ? applyEdits(code, edits).trimStart() : code
}

function moduleOf(item: ts.ImportDeclaration) {
	return (item.moduleSpecifier as ts.StringLiteral).text
}

function sdkName(name: string) {
	return `'${REPLACED.test(name) ? SDK : name}'`
}

/** `from 'x'`, `import('x')`, as a value or as a type, and `declare module 'x'`. */
function isModuleName({ parent }: ts.StringLiteral) {
	return ts.isImportDeclaration(parent)
		|| ts.isExportDeclaration(parent)
		|| ts.isModuleDeclaration(parent)
		|| (ts.isCallExpression(parent) && parent.expression.kind === ts.SyntaxKind.ImportKeyword)
		|| (ts.isLiteralTypeNode(parent) && ts.isImportTypeNode(parent.parent))
}

function isCallOf(expression: ts.Expression, name: string): boolean {
	if (ts.isAwaitExpression(expression)) return isCallOf(expression.expression, name)
	return ts.isCallExpression(expression) && ts.isIdentifier(expression.expression) && expression.expression.text === name
}

/** A property of the object given to `new Plugin()`. */
function isPluginOption({ name, parent }: ts.PropertyAssignment, option: string) {
	return name.getText() === option
		&& ts.isNewExpression(parent.parent)
		&& parent.parent.expression.getText() === 'Plugin'
}

/** `core` becomes `sdk`; the other plugins stay in `dependencies`. */
function convertDependencies(node: ts.PropertyAssignment, source: ts.SourceFile): Edit {
	const range = { start: node.getStart(source), end: node.end }
	const sdk = `sdk: '${SDK_RANGE}'`
	const entries = ts.isObjectLiteralExpression(node.initializer) ? node.initializer.properties : []
	const others = entries.filter(entry => entry.name?.getText(source) !== 'core').map(entry => entry.getText(source))
	return { ...range, text: others.length ? `${sdk},\n  dependencies: { ${others.join(', ')} }` : sdk }
}

/** Removes the statement or the JSON property, its comma and its line. */
function removal(node: ts.Node, source: ts.SourceFile): Edit {
	const code = source.text
	const lineBreak = /^,?[ \t]*\r?\n/.exec(code.slice(node.end))?.[0].length ?? 0
	const start = node.getStart(source)
	const indent = /[ \t]*$/.exec(code.slice(0, start))?.[0].length ?? 0
	return { start: start - indent, end: node.end + lineBreak, text: '' }
}

function applyEdits(code: string, edits: Edit[]) {
	return edits
		.toSorted((first, second) => second.start - first.start)
		.reduce((text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end), code)
}

function convertPackage(code: string) {
	const content = JSON.parse(code)
	const kept = Object.entries<string>(content.dependencies)
		.filter(([name, version]) => name !== 'reflect-metadata' && !version.startsWith('workspace:../../packages/'))
	content.scripts = { ...content.scripts, build: 'fragment build', dev: 'fragment dev' }
	content.dependencies = { [SDK]: 'workspace:*', ...Object.fromEntries(kept) }
	content.devDependencies = { ...content.devDependencies, '@fragment/cli': 'workspace:*' }
	return `${JSON.stringify(content, null, /^[ \t]+/m.exec(code)?.[0])}\n`
}

/** Edits the text, because the file has comments. */
function convertConfig(code: string) {
	const source = ts.parseJsonText('tsconfig.json', code)
	const root = source.statements[0]?.expression
	if (!root || !ts.isObjectLiteralExpression(root)) return code
	const options = findProperty(root, 'compilerOptions')?.initializer
	if (!options || !ts.isObjectLiteralExpression(options)) return code

	const old = [findProperty(root, 'references'), ...OLD_OPTIONS.map(name => findProperty(options, name))]
	const edits = old.filter(property => property !== undefined).map(property => removal(property, source))
	const added = Object.entries({ noEmit: true, types: ['bun'] }).filter(([name]) => !findProperty(options, name))
	const start = options.getStart(source) + 1
	edits.push({ start, end: start, text: added.map(([name, value]) => `\n    "${name}": ${JSON.stringify(value)},`).join('') })
	return applyEdits(code, edits)
}

function findProperty(node: ts.ObjectLiteralExpression, name: string) {
	return node.properties.filter(ts.isPropertyAssignment).find(property => ts.isStringLiteral(property.name) && property.name.text === name)
}
