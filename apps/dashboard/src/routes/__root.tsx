import { createRootRoute, Link } from '@tanstack/react-router'
import { buttonClass } from '../shared/ui/Button'
import { EmptyState } from '../shared/ui/EmptyState'

export const Route = createRootRoute({ notFoundComponent: NotFound })

function NotFound() {
	return (
		<main className="mx-auto max-w-2xl px-4 py-16">
			<title>Página não encontrada · Fragment</title>
			<EmptyState
				heading="h1"
				title="Página não encontrada"
				description="Este endereço não existe no Fragment."
				action={<Link to="/bots" className={buttonClass()}>Ir para os bots</Link>}
			/>
		</main>
	)
}
