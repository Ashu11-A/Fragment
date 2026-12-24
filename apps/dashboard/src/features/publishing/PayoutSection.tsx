import { formatPrice } from '../../shared/payments'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { usePayouts, useSales } from './usePublishing'

const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' })

export function PayoutSection() {
	return (
		<section>
			<h2 className="mb-4 font-semibold">Repasses</h2>
			<Content />
		</section>
	)
}

function Content() {
	const sales = useSales()
	const payouts = usePayouts()
	const error = sales.error ?? payouts.error
	const retry = () => {
		void sales.refetch()
		void payouts.refetch()
	}
	if (!sales.data || !payouts.data) return error ? <ErrorState error={error} onRetry={retry} /> : <Skeleton />
	const { balance } = sales.data
	return (
		<>
			{error && <StaleNotice onRetry={retry} />}
			<div className="mb-4 rounded-xl border bg-card p-4 text-sm">
				<h3 className="text-muted-foreground">Saldo das vendas pelo Stripe</h3>
				<p className="mt-0.5 text-lg font-semibold tabular-nums">{formatPrice(balance)}</p>
				<p className="mt-2 text-muted-foreground">
					{balance < 0
						? 'Houve reembolso de vendas que você já tinha recebido. Este valor será descontado das suas próximas vendas.'
						: 'É o que você tem a receber. Um administrador faz o pagamento fora do Fragment e registra o repasse aqui.'}
				</p>
			</div>
			{payouts.data.length === 0 ? <EmptyState title="Nenhum repasse" description="Cada pagamento que você receber pelas vendas do Stripe aparece aqui." /> : (
				<ul className="divide-y rounded-xl border bg-card">
					{payouts.data.map(({ id, amount, createdAt }) => (
						<li key={id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
							<time dateTime={createdAt}>{date.format(new Date(createdAt))}</time>
							<p className="font-medium tabular-nums">{formatPrice(amount)}</p>
						</li>
					))}
				</ul>
			)}
		</>
	)
}
