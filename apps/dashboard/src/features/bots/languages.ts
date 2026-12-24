/** The languages of Discord. */
const codes = [
	'bg', 'cs', 'da', 'de', 'el', 'en-GB', 'en-US', 'es-419', 'es-ES', 'fi', 'fr', 'hi', 'hr', 'hu', 'id', 'it',
	'ja', 'ko', 'lt', 'nl', 'no', 'pl', 'pt-BR', 'ro', 'ru', 'sv-SE', 'th', 'tr', 'uk', 'vi', 'zh-CN', 'zh-TW',
]

const names = new Intl.DisplayNames('pt-BR', { type: 'language' })

export const languages = codes
	.map(code => {
		const name = names.of(code)!
		return { code, name: name.charAt(0).toUpperCase() + name.slice(1) }
	})
	.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
