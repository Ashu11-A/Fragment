import { errorMessage } from '../api'
import { Button } from './Button'

/** In place of data that did not arrive. */
export function ErrorState({ error, onRetry }: { error: unknown, onRetry: () => void }) {
	return (
		<div role="alert" className="flex flex-col items-center rounded-xl border px-6 py-14 text-center">
			<p className="font-semibold">Não foi possível carregar</p>
			<p className="mt-1 max-w-md text-sm wrap-anywhere text-muted-foreground">{errorMessage(error)}</p>
			<Button variant="secondary" className="mt-4" onClick={onRetry}>Tentar de novo</Button>
		</div>
	)
}
