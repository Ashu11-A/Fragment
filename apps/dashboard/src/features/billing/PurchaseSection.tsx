import { formatPrice, saleStates, serviceNames } from '../../shared/payments'
import { Badge } from '../../shared/ui/Badge'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { usePurchases } from './useBilling'

const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' })

export function PurchaseSection() {
	return (
		<section>
			<h2 className="mb-4 font-semibold">Compras</h2>
			<PurchaseList />
		</section>
	)
}

function PurchaseList() {
	const { data: purchases, error, refetch } = usePurchases()
	if (!purchases) return error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton />
	return (
		<>
			{error && <StaleNotice onRetry={() => void refetch()} />}
			{purchases.length === 0 ? <EmptyState title="Nenhuma compra" description="Os plugins que você comprar na loja aparecem aqui." /> : (
				<ul className="divide-y rounded-xl border bg-card">
					{purchases.map(({ id, plugin, service, amount, refunded, status, paidAt }) => (
						<li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
							<div className="min-w-0 flex-1 basis-full sm:basis-48">
								<p className="font-medium wrap-anywhere">{plugin}</p>
								<p className="mt-0.5 text-xs text-muted-foreground">
									{serviceNames[service]}, <time dateTime={paidAt!}>{date.format(new Date(paidAt!))}</time>
								</p>
							</div>
							<div className="flex-1 tabular-nums sm:flex-none sm:text-right">
								<p>{formatPrice(amount)}</p>
								{refunded > 0 && <p className="mt-0.5 text-xs text-muted-foreground">Reembolso: {formatPrice(refunded)}</p>}
							</div>
							<div className="sm:w-32"><Badge {...saleStates[status]} /></div>
						</li>
					))}
				</ul>
			)}
		</>
	)
}
