/** Most browsers also carry the name of others, so the first match wins. */
const browsers: [RegExp, string][] = [
	[/Edg/, 'Edge'],
	[/OPR/, 'Opera'],
	[/SamsungBrowser/, 'Samsung Internet'],
	[/Firefox|FxiOS/, 'Firefox'],
	[/Chrome|CriOS/, 'Chrome'],
	[/Safari/, 'Safari'],
]

const systems: [RegExp, string][] = [
	[/Android/, 'Android'],
	[/iPhone/, 'iPhone'],
	[/iPad/, 'iPad'],
	[/Windows/, 'Windows'],
	[/Macintosh/, 'macOS'],
	[/CrOS/, 'ChromeOS'],
	[/Linux/, 'Linux'],
]

const match = (names: [RegExp, string][], userAgent: string) => names.find(([pattern]) => pattern.test(userAgent))?.[1]

/** "Chrome no Linux", from what the browser said at the login. */
export function deviceName(userAgent: string | null) {
	const browser = match(browsers, userAgent ?? '') ?? 'Navegador desconhecido'
	const system = match(systems, userAgent ?? '')
	return system ? `${browser} no ${system}` : browser
}
