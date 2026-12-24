import { clsx } from 'clsx'
import type { ComponentProps } from 'react'

const variants = {
	primary: 'bg-primary text-on-solid hover:bg-primary/90',
	secondary: 'bg-secondary text-foreground hover:bg-accent',
	ghost: 'text-foreground hover:bg-accent',
	destructive: 'bg-destructive text-on-solid hover:bg-destructive/90',
}

const sizes = {
	sm: 'h-8 px-3 text-xs',
	md: 'h-9 px-4 text-sm',
	icon: 'size-9 shrink-0',
}

export interface ButtonLook {
	variant?: keyof typeof variants
	size?: keyof typeof sizes
}

/** The look of a button, also for links. Disabled has its own colours, because opacity would take the contrast of the text. */
export function buttonClass({ variant = 'primary', size = 'md' }: ButtonLook = {}) {
	return clsx(
		'inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors',
		'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
		variants[variant],
		sizes[size],
	)
}

export function Button({ variant, size, className, ...props }: ComponentProps<'button'> & ButtonLook) {
	return <button type="button" {...props} className={clsx(buttonClass({ variant, size }), className)} />
}
