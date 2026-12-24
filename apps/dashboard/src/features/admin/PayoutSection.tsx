import { formatPrice } from '../../shared/payments'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { usePayoutList } from './usePayments'

const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' })

export function PayoutSection() {
	return (
		<section>
			<h2 className="mb-4 font-semibold">Repasses registrados</h2>
			<PayoutList />
		</section>
	)
}

function PayoutList() {
	const { data: payouts, error, refetch } = usePayoutList()
	if (!payouts) return error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton />
	return (
		<>
			{error && <StaleNotice onRetry={() => void refetch()} />}
			{payouts.length === 0 ? <EmptyState title="Nenhum repasse" description="Cada pagamento feito a um criador e registrado em Saldos dos criadores aparece aqui." /> : (
				<ul className="divide-y rounded-xl border bg-card">
					{payouts.map(({ id, creator, amount, admin, createdAt }) => (
						<li key={id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
							<div className="min-w-0">
								<p className="font-medium wrap-anywhere">{creator.name}</p>
								<p className="mt-0.5 text-xs wrap-anywhere text-muted-foreground">
									Registrado por {admin.name}, <time dateTime={createdAt}>{date.format(new Date(createdAt))}</time>
								</p>
							</div>
							<p className="font-medium tabular-nums">{formatPrice(amount)}</p>
						</li>
					))}
				</ul>
			)}
		</>
	)
}
