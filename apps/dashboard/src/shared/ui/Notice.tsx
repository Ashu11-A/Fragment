import { clsx } from 'clsx'
import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

const tones = {
	success: { Icon: CircleCheck, color: 'text-success' },
	warning: { Icon: TriangleAlert, color: 'text-warning' },
	error: { Icon: CircleAlert, color: 'text-destructive-text' },
}

interface NoticeProps {
	tone: keyof typeof tones
	className?: string
	children: ReactNode
}

/** Message beside what caused it. Screen readers say it when it appears; an error interrupts them. */
export function Notice({ tone, className, children }: NoticeProps) {
	const { Icon, color } = tones[tone]
	return (
		<div role={tone === 'error' ? 'alert' : 'status'} className={clsx('flex gap-2 rounded-md border bg-card px-3 py-2 text-sm', className)}>
			<Icon className={clsx('mt-0.5 size-4 shrink-0', color)} aria-hidden />
			<div className="min-w-0 wrap-anywhere">{children}</div>
		</div>
	)
}
