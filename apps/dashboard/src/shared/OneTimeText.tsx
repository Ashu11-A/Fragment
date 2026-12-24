import { useId, useState, type ReactNode } from 'react'
import { Button } from './ui/Button'

interface OneTimeTextProps {
	label: string
	/** The secret, or a command that has it. */
	text: string
	/** What to do with it, and what to do when it is lost. */
	children: ReactNode
	copyLabel: string
	closeLabel: string
	onClose: () => void
}

/** A secret that the API answers only once. Goes in the page and not in a dialog, because a click outside a dialog would lose it. */
export function OneTimeText({ label, text, children, copyLabel, closeLabel, onClose }: OneTimeTextProps) {
	const [copyResult, setCopyResult] = useState('')
	const id = useId()
	const hintId = useId()
	const copy = () => navigator.clipboard.writeText(text).then(
		() => setCopyResult('Copiado.'),
		() => setCopyResult('O navegador não deixou copiar. Selecione o texto e copie.'),
	)
	return (
		<>
			<label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label>
			<textarea
				id={id}
				readOnly
				autoFocus
				value={text}
				aria-describedby={hintId}
				className="field-sizing-content block w-full resize-none rounded-md border bg-input px-3 py-2 font-mono text-sm wrap-anywhere"
				onFocus={event => event.currentTarget.select()}
			/>
			<div id={hintId} className="mt-3 max-w-prose space-y-2 text-sm text-muted-foreground">{children}</div>
			<div className="mt-5 flex flex-wrap items-center gap-2">
				{/* Browsers have no clipboard in pages opened by http, except in this machine. */}
				{isSecureContext && <Button onClick={() => void copy()}>{copyLabel}</Button>}
				<Button variant="secondary" onClick={onClose}>{closeLabel}</Button>
				<span role="status" className="text-sm">{copyResult}</span>
			</div>
		</>
	)
}
