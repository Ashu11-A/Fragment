import { useState } from 'react'

/** The picture is on Discord or Google and can be gone: the initials stay in its place. */
export function Avatar({ name, url }: { name: string, url: string | null }) {
	const [brokenUrl, setBrokenUrl] = useState<string | null>(null)
	if (url && url !== brokenUrl) {
		return <img src={url} alt="" referrerPolicy="no-referrer" className="size-8 shrink-0 rounded-full" onError={() => setBrokenUrl(url)} />
	}
	const initials = name.trim().split(/\s+/).slice(0, 2).map(word => [...word][0]).join('').toUpperCase()
	return <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-on-solid">{initials}</span>
}
