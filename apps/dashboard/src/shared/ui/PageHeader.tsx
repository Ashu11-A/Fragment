import type { ReactNode } from 'react'

/** Top of each screen. Also names the browser tab. */
export function PageHeader({ title, actions }: { title: string, actions?: ReactNode }) {
	return (
		<div className="mb-6 flex flex-wrap items-center justify-between gap-3">
			<title>{`${title} · Fragment`}</title>
			<h1 className="min-w-0 text-2xl font-bold tracking-tight wrap-anywhere">{title}</h1>
			{actions}
		</div>
	)
}
