import { errorMessage } from '../../shared/api'
import { Button } from '../../shared/ui/Button'
import { Notice } from '../../shared/ui/Notice'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { ActivityList } from './ActivityList'
import { StateBadge } from './StateBadge'
import { useBot, useBotPower } from './useBot'
import { useBotState } from './useBotFeed'

const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })

export function OverviewScreen({ botId }: { botId: number }) {
	const bot = useBot(botId)
	const { data: live, error, retry } = useBotState(botId)
	const { status, statusReason, online } = live ?? bot
	const usage = (value: number | null | undefined, unit: string) => {
		if (typeof value === 'number') return `${decimal.format(value)}${unit}`
		return live || error ? 'Sem leitura' : 'Carregando…'
	}
	return (
		<>
			{Boolean(error) && <StaleNotice onRetry={retry} />}
			<section aria-label="Estado" className="rounded-xl border bg-card p-5">
				<div className="flex flex-wrap items-center justify-between gap-4">
					<div role="status" className="flex"><StateBadge state={{ enabled: bot.enabled, status, online }} /></div>
					<PowerControls botId={botId} enabled={bot.enabled} />
				</div>
				{status === 'failed' && statusReason && <Notice tone="error" className="mt-4">{statusReason}</Notice>}
				<dl className="mt-5 flex flex-wrap gap-x-12 gap-y-4 border-t pt-4 text-sm">
					<div>
						<dt className="text-muted-foreground">CPU</dt>
						<dd className="mt-0.5 font-medium tabular-nums">{usage(live?.cpuPercent, '%')}</dd>
					</div>
					<div>
						<dt className="text-muted-foreground">Memória</dt>
						<dd className="mt-0.5 font-medium tabular-nums">{usage(live?.memoryMb, ' MB')}</dd>
					</div>
				</dl>
			</section>
			<section aria-labelledby="activity" className="mt-8">
				<h2 id="activity" className="mb-3 font-semibold">Atividade</h2>
				<ActivityList botId={botId} />
			</section>
		</>
	)
}

function PowerControls({ botId, enabled }: { botId: number, enabled: boolean }) {
	const { mutate, isPending, error } = useBotPower(botId)
	return (
		<>
			<div className="flex flex-wrap gap-2">
				<Button variant={enabled ? 'secondary' : 'primary'} disabled={isPending} onClick={() => mutate(enabled ? 'stop' : 'start')}>
					{enabled ? 'Desligar' : 'Ligar'}
				</Button>
				{enabled && <Button variant="secondary" disabled={isPending} onClick={() => mutate('restart')}>Reiniciar</Button>}
			</div>
			{error && <Notice tone="error" className="w-full">{errorMessage(error)}</Notice>}
		</>
	)
}
