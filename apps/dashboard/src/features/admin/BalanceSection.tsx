import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { formatPrice } from '../../shared/payments'
import { Button } from '../../shared/ui/Button'
import { Confirmation } from '../../shared/ui/Confirmation'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { useBalances, usePayoutRecord, type Balance } from './usePayments'

export function BalanceSection() {
	const heading = useRef<HTMLHeadingElement>(null)
	// A copy of the row: the list can change while the dialog is open, and the value paid is the one that the dialog shows.
	const [paying, setPaying] = useState<Balance | null>(null)
	const close = () => {
		flushSync(() => setPaying(null))
		// The button that opened the dialog leaves the list with the balance.
		if (document.activeElement === document.body) heading.current!.focus()
	}
	return (
		<section>
			<h2 ref={heading} tabIndex={-1} className="font-semibold">Saldos dos criadores</h2>
			<p className="mt-1 mb-4 text-sm text-muted-foreground">Só as vendas pelo Stripe. Nas vendas pelo Mercado Pago, a parte do criador vai direto para a conta dele.</p>
			<BalanceList onPay={setPaying} />
			{paying && <PayoutDialog payout={paying} onClose={close} />}
		</section>
	)
}

function BalanceList({ onPay }: { onPay: (balance: Balance) => void }) {
	const { data: balances, error, refetch } = useBalances()
	if (!balances) return error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton />
	return (
		<>
			{error && <StaleNotice onRetry={() => void refetch()} />}
			{balances.length === 0 ? <EmptyState title="Nenhum saldo" description="Os criadores com valores a receber ou a descontar aparecem aqui." /> : (
				<ul className="divide-y rounded-xl border bg-card">
					{balances.map(item => (
						<li key={item.creator.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
							<div className="min-w-0 flex-1 basis-full sm:basis-48">
								<p className="font-medium wrap-anywhere">{item.creator.name}</p>
								{item.balance < 0 && <p className="mt-0.5 text-xs text-muted-foreground">Será descontado das próximas vendas.</p>}
							</div>
							<p className="flex-1 font-medium tabular-nums sm:flex-none">{formatPrice(item.balance)}</p>
							{item.balance > 0 && (
								<Button variant="secondary" size="sm" aria-label={`Registrar repasse para ${item.creator.name}`} onClick={() => onPay(item)}>
									Registrar repasse
								</Button>
							)}
						</li>
					))}
				</ul>
			)}
		</>
	)
}

function PayoutDialog({ payout: { creator, balance }, onClose }: { payout: Balance, onClose: () => void }) {
	const { mutate, isPending, error } = usePayoutRecord()
	return (
		<Confirmation
			title={`Registrar o repasse para ${creator.name}?`}
			action="Registrar repasse"
			variant="primary"
			isPending={isPending}
			error={error}
			onConfirm={() => mutate({ userId: creator.id, amount: balance }, { onSuccess: onClose })}
			onClose={onClose}
		>
			<p>Valor: <strong className="font-medium text-foreground tabular-nums">{formatPrice(balance)}</strong></p>
			<p>O pagamento é feito fora do Fragment. Registre só depois de pagar este valor ao criador, porque o registro não pode ser desfeito.</p>
		</Confirmation>
	)
}
