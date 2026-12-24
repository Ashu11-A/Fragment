import { saleStates, serviceNames } from '../../shared/payments'
import { SaleValues } from '../../shared/SaleValues'
import { Badge } from '../../shared/ui/Badge'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { useSales, type Sale } from './usePublishing'

const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' })

export function SaleSection() {
	return (
		<section>
			<h2 className="mb-4 font-semibold">Vendas</h2>
			<SaleList />
		</section>
	)
}

function SaleList() {
	const { data, error, refetch } = useSales()
	if (!data) return error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton />
	const { sales } = data
	return (
		<>
			{error && <StaleNotice onRetry={() => void refetch()} />}
			{sales.some(({ serviceFeeDeducted }) => serviceFeeDeducted) && (
				<p className="mb-4 text-sm text-muted-foreground">Nas vendas pelo Mercado Pago, ele ainda desconta a tarifa dele da sua parte.</p>
			)}
			{sales.length === 0 ? <EmptyState title="Nenhuma venda" description="As vendas dos seus plugins pagos aparecem aqui." /> : (
				<ul className="divide-y rounded-xl border bg-card">
					{sales.map(sale => <SaleItem key={sale.id} sale={sale} />)}
				</ul>
			)}
		</>
	)
}

function SaleItem({ sale }: { sale: Sale }) {
	const { plugin, service, status, paidAt } = sale
	return (
		<li className="px-4 py-3 text-sm">
			<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
				<div className="min-w-0 flex-1 basis-48">
					<p className="font-medium wrap-anywhere">{plugin}</p>
					<p className="mt-0.5 text-xs text-muted-foreground">
						{serviceNames[service]}, <time dateTime={paidAt!}>{date.format(new Date(paidAt!))}</time>
					</p>
				</div>
				<Badge {...saleStates[status]} />
			</div>
			<SaleValues sale={sale} shareLabel="Sua parte" />
		</li>
	)
}
