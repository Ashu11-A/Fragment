import { Hexagon } from 'lucide-react'
import { useEffect } from 'react'
import { queryClient } from '../../shared/api'
import { buttonClass } from '../../shared/ui/Button'
import { Notice } from '../../shared/ui/Notice'
import { failureText } from './failures'
import { ServiceIcon, services } from './services'

export function LoginScreen({ failure }: { failure?: string }) {
	// Nothing of who was signed in before can reach the next person.
	useEffect(() => queryClient.clear(), [])

	return (
		<main className="flex min-h-dvh items-center justify-center p-6">
			<title>Entrar · Fragment</title>
			<div className="w-full max-w-sm">
				<Hexagon className="size-10 text-primary-text" aria-hidden />
				<h1 className="mt-6 text-2xl font-bold tracking-tight">Entre no Fragment</h1>
				<p className="mt-2 text-sm text-muted-foreground">Crie e controle seus bots do Discord. A conta é criada no primeiro login.</p>
				{failure !== undefined && <Notice tone="error" className="mt-6">{failureText(failure)}</Notice>}
				<div className="mt-6 flex flex-col gap-3">
					{services.map(({ id, name }) => (
						<a key={id} href={`/auth/${id}/login`} className={buttonClass({ variant: 'secondary' })}>
							<ServiceIcon id={id} />
							Entrar com {name}
						</a>
					))}
				</div>
			</div>
		</main>
	)
}
