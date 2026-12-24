import { useState } from 'react'
import { Badge } from '../../shared/ui/Badge'
import { Button } from '../../shared/ui/Button'
import { Confirmation } from '../../shared/ui/Confirmation'
import { ErrorState } from '../../shared/ui/ErrorState'
import { PageHeader } from '../../shared/ui/PageHeader'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { usePromotion, useRollout, useRuntimes, type Rollout, type Runtime } from './useRuntimes'

const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

const rolloutStates = {
	running: { label: 'Liberação em andamento', dot: 'bg-warning' },
	stopped: { label: 'Liberação parada', dot: 'bg-destructive-text' },
	finished: { label: 'Liberação concluída', dot: 'bg-success' },
} satisfies Record<Rollout['state'], { label: string, dot: string }>

export function RuntimeScreen() {
	return (
		<div className="max-w-3xl">
			<PageHeader title="Versões do bot" />
			<p className="mb-4 text-sm text-muted-foreground">A CI registra cada imagem. Ao promover uma, os bots conectados reiniciam em lotes para usá-la.</p>
			<RuntimeList />
		</div>
	)
}

/** Without an empty state, because the API registers the first version when it starts. */
function RuntimeList() {
	const { data: runtimes, error: listError, refetch: refetchList } = useRuntimes()
	const { data: rollout, error: rolloutError, refetch: refetchRollout } = useRollout()
	const [promoting, setPromoting] = useState<Runtime | null>(null)
	const error = listError ?? rolloutError
	const retry = () => void Promise.all([refetchList(), refetchRollout()])
	if (!runtimes || rollout === undefined) return error ? <ErrorState error={error} onRetry={retry} /> : <Skeleton />
	const released = runtimes.find(({ id }) => id === rollout?.runtimeId)
	const isUnfinished = rollout !== null && rollout.state !== 'finished'
	return (
		<>
			{error && <StaleNotice onRetry={retry} />}
			{rollout && released && <RolloutStatus rollout={rollout} runtime={released} />}
			<ul className="divide-y rounded-xl border bg-card">
				{runtimes.map(runtime => (
					<li key={runtime.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 text-sm">
						<div className="min-w-0 flex-1 basis-60">
							<h2 className="font-medium">SDK {runtime.sdk}</h2>
							<p className="mt-1 font-mono text-xs wrap-anywhere">{runtime.image}</p>
							<p className="mt-1 text-xs text-muted-foreground">
								Registrada em <time dateTime={runtime.createdAt}>{dateTime.format(new Date(runtime.createdAt))}</time>
							</p>
						</div>
						{runtime.promoted && <Badge label="Promovida" dot="bg-success" />}
						{(!runtime.promoted || isUnfinished) && <Button variant="secondary" size="sm" aria-label={`Promover ${nameOf(runtime)}`} onClick={() => setPromoting(runtime)}>Promover</Button>}
					</li>
				))}
			</ul>
			{promoting && <PromotionDialog runtime={promoting} onClose={() => setPromoting(null)} />}
		</>
	)
}

function RolloutStatus({ rollout: { state, moved, total, failedBot, reason }, runtime }: { rollout: Rollout, runtime: Runtime }) {
	return (
		<div role="status" className="mb-4 space-y-2 rounded-xl border bg-card px-4 py-3 text-sm wrap-anywhere">
			<Badge {...rolloutStates[state]} />
			<p>Bots que receberam {nameOf(runtime)}: {moved} de {total}</p>
			{state === 'stopped' && (
				<>
					<p>{failedBot ? `O bot ${failedBot.name} (nº ${failedBot.id})` : 'Um bot já excluído'} falhou e voltou para a versão anterior.</p>
					{reason && <p>Motivo: {reason}</p>}
					<p className="text-muted-foreground">Nenhum outro bot recebe esta versão. Promova-a de novo para continuar, ou promova outra para substituí-la.</p>
				</>
			)}
		</div>
	)
}

function PromotionDialog({ runtime, onClose }: { runtime: Runtime, onClose: () => void }) {
	const { mutate, isPending, error } = usePromotion()
	return (
		<Confirmation
			title={`Promover ${nameOf(runtime)}?`}
			action="Promover"
			variant="primary"
			isPending={isPending}
			error={error}
			onConfirm={() => mutate({ id: runtime.id }, { onSuccess: onClose })}
			onClose={onClose}
		>
			<p className="font-mono text-xs wrap-anywhere text-foreground">{runtime.image}</p>
			<p>Os bots conectados reiniciam em lotes para receber esta versão. Se um deles falhar, a liberação para e ele volta para a versão anterior.</p>
			<p>Os outros bots recebem a versão na próxima vez que iniciarem, depois que a liberação terminar.</p>
		</Confirmation>
	)
}

/** The date tells apart two images with the same SDK. */
const nameOf = ({ sdk, createdAt }: Runtime) => `a versão de ${dateTime.format(new Date(createdAt))} (SDK ${sdk})`
