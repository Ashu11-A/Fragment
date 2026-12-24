import { useEffect, useRef } from 'react'
import { Button } from './Button'
import { Field } from './Field'

interface SearchFormProps {
	label: string
	/** The one in the address. */
	search?: string
	maxLength: number
	/** Without a text, shows everything. */
	onSearch: (search: string | undefined) => void
}

/** Search whose text stays in the address of the screen. */
export function SearchForm({ label, search = '', maxLength, onSearch }: SearchFormProps) {
	const input = useRef<HTMLInputElement>(null)
	// The address also changes by the buttons of the browser.
	useEffect(() => {
		input.current!.value = search
	}, [search])
	return (
		<form
			role="search"
			className="mb-6 flex flex-wrap items-end gap-2"
			onSubmit={event => {
				event.preventDefault()
				onSearch(input.current!.value.trim() || undefined)
			}}
		>
			<div className="w-full sm:w-80">
				<Field ref={input} label={label} type="search" defaultValue={search} maxLength={maxLength} autoComplete="off" />
			</div>
			<Button type="submit" variant="secondary">Buscar</Button>
		</form>
	)
}
