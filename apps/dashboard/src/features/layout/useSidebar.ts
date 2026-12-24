import { useState } from 'react'

/** The only preference kept in this browser. */
export function useSidebar() {
	const [isOpen, setIsOpen] = useState(() => localStorage.getItem('sidebar') !== 'closed')
	const setOpen = (next: boolean) => {
		localStorage.setItem('sidebar', next ? 'open' : 'closed')
		setIsOpen(next)
	}
	return { isOpen, setOpen }
}
