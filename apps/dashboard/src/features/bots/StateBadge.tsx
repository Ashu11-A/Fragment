import { clsx } from 'clsx'
import type { Outputs } from '../../shared/api'

type State = Pick<Outputs['bots']['get'], 'enabled' | 'status' | 'online'>

/** Joins what the owner asked for with what the node reported. */
function describe({ enabled, status, online }: State) {
	if (status === 'failed') return { label: 'Falhou', dot: 'bg-destructive-text' }
	if (!enabled) {
		if (!status || status === 'stopped') return { label: 'Desligado', dot: 'bg-muted-foreground' }
		return { label: 'Desligando', dot: 'bg-warning' }
	}
	if (status === 'running') return online ? { label: 'Online', dot: 'bg-success' } : { label: 'Conectando', dot: 'bg-warning' }
	if (status === 'pulling') return { label: 'Preparando', dot: 'bg-warning' }
	if (status === 'starting') return { label: 'Iniciando', dot: 'bg-warning' }
	return { label: 'Aguardando o node', dot: 'bg-warning' }
}

export function StateBadge({ state }: { state: State }) {
	const { label, dot } = describe(state)
	return (
		<span className="inline-flex shrink-0 items-center gap-2 text-sm font-medium">
			<span className={clsx('size-2 rounded-full', dot)} aria-hidden />
			{label}
		</span>
	)
}
