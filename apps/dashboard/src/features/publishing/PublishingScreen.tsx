import { useState } from 'react'
import { describePrice } from '../../shared/payments'
import { Badge } from '../../shared/ui/Badge'
import { Button } from '../../shared/ui/Button'
import { Confirmation } from '../../shared/ui/Confirmation'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { PageHeader } from '../../shared/ui/PageHeader'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { ConnectionFailure, ConnectionSection } from './ConnectionSection'
import { PayoutSection } from './PayoutSection'
import { PriceForm } from './PriceForm'
import { SaleSection } from './SaleSection'
import { SubmissionForm } from './SubmissionForm'
import { useOwnPlugins, useWithdrawal, type OwnPlugin, type Release } from './usePublishing'

const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' })

const states = {
	pending: { label: 'Em análise', dot: 'bg-warning' },
	approved: { label: 'Aprovada', dot: 'bg-success' },
	refused: { label: 'Recusada', dot: 'bg-destructive-text' },
	withdrawn: { label: 'Retirada', dot: 'bg-muted-foreground' },
} satisfies Record<Release['status'], { label: string, dot: string }>

/** `failure` is the code of a connection with Mercado Pago that did not work. */
export function PublishingScreen({ failure }: { failure?: string }) {
	return (
		<>
			<PageHeader title="Publicação" />
			<div className="max-w-3xl space-y-8">
				{failure !== undefined && <ConnectionFailure code={failure} />}
				<SubmissionForm />
				<section>
					<h2 className="mb-4 font-semibold">Seus plugins</h2>
					<PluginList />
				</section>
				<ConnectionSection />
				<PayoutSection />
				<SaleSection />
			</div>
		</>
	)
}

function PluginList() {
	const { data: plugins, error, refetch } = useOwnPlugins()
	if (!plugins) return error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton />
	return (
		<>
			{error && <StaleNotice onRetry={() => void refetch()} />}
			{plugins.length === 0 && <EmptyState title="Nenhum plugin enviado" description="Cada versão que você enviar aparece aqui com o resultado da análise." />}
			<ul className="space-y-4">
				{plugins.map(plugin => <PluginItem key={plugin.key} plugin={plugin} />)}
			</ul>
		</>
	)
}

function PluginItem({ plugin: { key, price, releases } }: { plugin: OwnPlugin }) {
	const [withdrawing, setWithdrawing] = useState<string | null>(null)
	const [isPricing, setPricing] = useState(false)
	return (
		<li className="rounded-xl border bg-card">
			<div className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
				<div className="min-w-0 flex-1">
					<h3 className="font-medium wrap-anywhere">{key}</h3>
					<p className="mt-0.5 text-sm tabular-nums text-muted-foreground">{describePrice(price)}</p>
				</div>
				<Button variant="secondary" size="sm" aria-label={`Mudar preço de ${key}`} onClick={() => setPricing(true)}>Mudar preço</Button>
			</div>
			<ul className="divide-y border-t">
				{releases.map(({ version, status, reason, createdAt }) => (
					<li key={version} className="px-4 py-3">
						<div className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-2">
							<div className="min-w-0 flex-1 text-sm">
								<p className="font-medium wrap-anywhere tabular-nums">{version}</p>
								<p className="mt-0.5 text-xs text-muted-foreground">
									Enviada em <time dateTime={createdAt}>{date.format(new Date(createdAt))}</time>
								</p>
							</div>
							<Badge {...states[status]} />
							{status === 'approved' && (
								<Button variant="secondary" size="sm" aria-label={`Retirar ${key} ${version}`} onClick={() => setWithdrawing(version)}>Retirar</Button>
							)}
						</div>
						{reason && <p className="mt-2 text-sm wrap-anywhere whitespace-pre-line">Motivo: {reason}</p>}
					</li>
				))}
			</ul>
			{isPricing && <PriceForm plugin={key} price={price} onClose={() => setPricing(false)} />}
			{withdrawing && <WithdrawalDialog plugin={key} version={withdrawing} onClose={() => setWithdrawing(null)} />}
		</li>
	)
}

function WithdrawalDialog({ plugin, version, onClose }: { plugin: string, version: string, onClose: () => void }) {
	const { mutate, isPending, error } = useWithdrawal()
	return (
		<Confirmation
			title={`Retirar a versão ${version} de ${plugin}?`}
			action="Retirar"
			isPending={isPending}
			error={error}
			onConfirm={() => mutate({ key: plugin, version }, { onSuccess: onClose })}
			onClose={onClose}
		>
			<p>Ela sai da loja e não pode mais ser instalada. Os bots que já usam esta versão continuam com ela.</p>
			<p>Isso não pode ser desfeito, e o número {version} não pode ser usado de novo.</p>
		</Confirmation>
	)
}
