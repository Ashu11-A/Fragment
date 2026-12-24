import type { ReactNode } from 'react'
import { errorMessage } from '../api'
import { Button, type ButtonLook } from './Button'
import { Dialog } from './Dialog'
import { Notice } from './Notice'

interface ConfirmationProps {
	/** Names the item, as in "Excluir o bot Loja?". */
	title: string
	/** What the person loses, or what changes. */
	children: ReactNode
	/** The verb of the button, as in "Excluir". */
	action: string
	/** `primary` when nothing is lost. */
	variant?: ButtonLook['variant']
	isPending: boolean
	/** Of the last attempt. */
	error: unknown
	onConfirm: () => void
	onClose: () => void
}

/** Question before an action that cannot be undone. */
export function Confirmation({ title, children, action, variant = 'destructive', isPending, error, onConfirm, onClose }: ConfirmationProps) {
	return (
		<Dialog title={title} onClose={onClose}>
			<div className="space-y-4 text-sm text-muted-foreground">{children}</div>
			{Boolean(error) && <Notice tone="error" className="mt-4">{errorMessage(error)}</Notice>}
			<div className="mt-6 flex flex-wrap justify-end gap-2">
				<Button variant="secondary" onClick={onClose}>Cancelar</Button>
				<Button variant={variant} disabled={isPending} onClick={onConfirm}>{action}</Button>
			</div>
		</Dialog>
	)
}
