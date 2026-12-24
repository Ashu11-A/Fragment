import { clsx } from 'clsx'
import { useId, type ComponentProps } from 'react'

/** The look of an input, also for a select. */
export const inputClass = 'h-9 w-full min-w-0 rounded-md border bg-input px-3 text-sm placeholder:text-muted-foreground'

export function Field({ label, hint, className, ...props }: ComponentProps<'input'> & { label: string, hint?: string }) {
	const id = useId()
	const hintId = useId()
	return (
		<div>
			<label htmlFor={id} className="mb-1.5 block text-sm font-medium wrap-anywhere">{label}</label>
			<input {...props} id={id} aria-describedby={hint && hintId} className={clsx(inputClass, 'read-only:text-muted-foreground', className)} />
			{hint && <p id={hintId} className="mt-1.5 text-xs wrap-anywhere text-muted-foreground">{hint}</p>}
		</div>
	)
}
