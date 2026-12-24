import { useState } from 'react'
import { Button } from '../../shared/ui/Button'
import { Confirmation } from '../../shared/ui/Confirmation'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Skeleton } from '../../shared/ui/Skeleton'
import { deviceName } from './devices'
import { useSessionEnding, useSessions, type Session } from './useSessions'

const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

export function SessionSection() {
	return (
		<section>
			<h2 className="font-semibold">Sessões</h2>
			<p className="mt-1 mb-4 text-sm text-muted-foreground">Navegadores em que esta conta está aberta.</p>
			<SessionList />
		</section>
	)
}

function SessionList() {
	const { data: sessions, error, refetch } = useSessions()
	const [ending, setEnding] = useState<Session | null>(null)
	if (!sessions) return error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton />
	return (
		<>
			<ul className="divide-y rounded-xl border bg-card">
				{sessions.map(session => (
					<li key={session.id} className="flex items-center gap-4 px-4 py-3 text-sm">
						<div className="min-w-0 flex-1">
							<p className="font-medium">{deviceName(session.userAgent)}</p>
							<p className="mt-0.5 text-xs text-muted-foreground">
								{session.current && <span className="font-medium text-primary-text">Sessão atual · </span>}
								Entrou em <time dateTime={session.createdAt}>{dateTime.format(new Date(session.createdAt))}</time>
							</p>
						</div>
						<Button
							variant="secondary"
							size="sm"
							aria-label={session.current ? 'Sair desta sessão' : `Encerrar ${nameOf(session)}`}
							onClick={() => setEnding(session)}
						>
							{session.current ? 'Sair' : 'Encerrar'}
						</Button>
					</li>
				))}
			</ul>
			{ending && <EndingDialog session={ending} onClose={() => setEnding(null)} />}
		</>
	)
}

function EndingDialog({ session, onClose }: { session: Session, onClose: () => void }) {
	const { mutate, isPending, error } = useSessionEnding(session)
	return (
		<Confirmation
			title={`${session.current ? 'Sair da sessão atual:' : 'Encerrar a sessão'} ${nameOf(session)}?`}
			action={session.current ? 'Sair' : 'Encerrar'}
			isPending={isPending}
			error={error}
			onConfirm={() => mutate({ id: session.id }, { onSuccess: onClose })}
			onClose={onClose}
		>
			<p>{session.current ? 'Este navegador' : 'Esse navegador'} sai da conta e precisa de um novo login para voltar. Os bots continuam ligados.</p>
		</Confirmation>
	)
}

/** The date tells apart two sessions of the same browser. */
const nameOf = ({ userAgent, createdAt }: Session) => `${deviceName(userAgent)} (${dateTime.format(new Date(createdAt))})`
