import { Button } from './Button'

interface PaginationProps {
	/** From 1. It lives in the address of the screen. */
	page: number
	pageCount: number
	onChange: (page: number) => void
}

export function Pagination({ page, pageCount, onChange }: PaginationProps) {
	return (
		<nav aria-label="Páginas" className="flex items-center justify-between gap-3 text-sm">
			<Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>Anterior</Button>
			<span className="text-muted-foreground tabular-nums" aria-live="polite">Página {page} de {pageCount}</span>
			<Button variant="secondary" size="sm" disabled={page >= pageCount} onClick={() => onChange(page + 1)}>Próxima</Button>
		</nav>
	)
}
