const [, file] = process.argv
let outcome
try {
	const { inspect, PluginDefinition } = await import('@fragment/plugin-sdk')
	const { default: plugin } = await import(file)
	if (!(plugin instanceof PluginDefinition)) throw new Error('O arquivo não é um plugin desta versão do Fragment.')
	outcome = { Ok: await inspect(plugin) }
} catch (error) {
	outcome = { Err: String(error) }
}
// The plugin may have printed something without a line break.
await Bun.write(Bun.stdout, `\n${JSON.stringify(outcome)}\n`)
// The `setup` may have left timers active.
process.exit()
