/** In place of a list or a screen while its data does not arrive. */
export function Skeleton({ rows = 3 }: { rows?: number }) {
	return (
		<div role="status" aria-label="Carregando" className="space-y-3">
			{Array.from({ length: rows }, (_, row) => <div key={row} className="h-16 rounded-xl bg-card motion-safe:animate-pulse" />)}
		</div>
	)
}
