import type { ReactNode } from 'react'

interface EmptyStateProps {
	title: string
	description: string
	/** What to do next. */
	action?: ReactNode
	/** `h1` when nothing else is on the screen. */
	heading?: 'h1' | 'h2'
}

export function EmptyState({ title, description, action, heading: Heading = 'h2' }: EmptyStateProps) {
	return (
		<div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-14 text-center">
			<Heading className="font-semibold">{title}</Heading>
			<p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p>
			{action && <div className="mt-4">{action}</div>}
		</div>
	)
}
