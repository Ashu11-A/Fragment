import { clsx } from 'clsx'

/** A state in words, with a dot in its colour. */
export function Badge({ label, dot }: { label: string, dot: string }) {
	return (
		<span className="inline-flex shrink-0 items-center gap-2 text-sm font-medium">
			<span className={clsx('size-2 rounded-full', dot)} aria-hidden />
			{label}
		</span>
	)
}
