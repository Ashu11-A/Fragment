import { clsx } from 'clsx'
import { X } from 'lucide-react'
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Button } from './Button'

interface DialogProps {
	title: string
	onClose: () => void
	/** `left` is a drawer, for the menu of narrow screens. */
	side?: 'center' | 'left'
	children: ReactNode
}

/** Open while mounted. The browser keeps the focus inside and gives it back at the end. */
export function Dialog({ title, onClose, side = 'center', children }: DialogProps) {
	const element = useRef<HTMLDialogElement>(null)
	const titleId = useId()
	useLayoutEffect(() => {
		const dialog = element.current!
		dialog.showModal()
		return () => dialog.close()
	}, [])

	return (
		<dialog
			ref={element}
			aria-labelledby={titleId}
			closedby="any"
			onCancel={event => {
				event.preventDefault()
				onClose()
			}}
			className={clsx(
				'text-foreground backdrop:bg-overlay',
				side === 'center' && 'inset-x-4 m-auto w-auto max-w-lg rounded-xl border bg-card p-6',
				side === 'left' && 'mr-auto h-dvh max-h-none w-72 bg-sidebar p-3',
			)}
		>
			<div className="mb-4 flex items-center justify-between gap-3">
				<h2 id={titleId} className="min-w-0 text-lg font-semibold wrap-anywhere">{title}</h2>
				<Button variant="ghost" size="icon" aria-label="Fechar" onClick={onClose}>
					<X className="size-4" aria-hidden />
				</Button>
			</div>
			{children}
		</dialog>
	)
}
