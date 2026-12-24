import { useId, type ComponentProps } from 'react'
import { inputClass } from './Field'

export function Select({ label, hint, ...props }: ComponentProps<'select'> & { label: string, hint?: string }) {
	const id = useId()
	const hintId = useId()
	return (
		<div>
			<label htmlFor={id} className="mb-1.5 block text-sm font-medium wrap-anywhere">{label}</label>
			<select {...props} id={id} aria-describedby={hint && hintId} className={inputClass} />
			{hint && <p id={hintId} className="mt-1.5 text-xs wrap-anywhere text-muted-foreground">{hint}</p>}
		</div>
	)
}
