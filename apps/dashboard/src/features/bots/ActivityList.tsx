import { clsx } from 'clsx'
import { CircleAlert, Info, TriangleAlert } from 'lucide-react'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { ACTIVITY_LIMIT, useBotActivity } from './useBotFeed'

const levels = {
	info: { label: 'Informação', Icon: Info, color: 'text-primary-text' },
	warn: { label: 'Aviso', Icon: TriangleAlert, color: 'text-warning' },
	error: { label: 'Erro', Icon: CircleAlert, color: 'text-destructive-text' },
}

const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium' })

/** Newest first. */
export function ActivityList({ botId }: { botId: number }) {
	const { data: records, isOpen, error, retry } = useBotActivity(botId)
	if (!records) {
		if (error) return <ErrorState error={error} onRetry={retry} />
		if (!isOpen) return <Skeleton />
		return <EmptyState title="Nenhuma atividade ainda" description="Os avisos e as falhas do bot aparecem aqui." />
	}
	return (
		<>
			{Boolean(error) && <StaleNotice onRetry={retry} />}
			<ul className="divide-y rounded-xl border bg-card">
				{records.toReversed().map(({ id, at, level, plugin, message }) => {
					const { label, Icon, color } = levels[level]
					return (
						<li key={id} className="flex gap-3 px-4 py-3 text-sm">
							<Icon className={clsx('mt-0.5 size-4 shrink-0', color)} role="img" aria-label={label} />
							<div className="min-w-0">
								<p className="whitespace-pre-wrap wrap-anywhere">{message}</p>
								<p className="mt-1 text-xs text-muted-foreground">
									<time dateTime={at}>{dateTime.format(new Date(at))}</time>
									{plugin && ` · plugin ${plugin}`}
								</p>
							</div>
						</li>
					)
				})}
			</ul>
			{records.length === ACTIVITY_LIMIT && <p className="mt-3 text-xs text-muted-foreground">Só os {ACTIVITY_LIMIT} registros mais recentes aparecem aqui.</p>}
		</>
	)
}
