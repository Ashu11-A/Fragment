import { Link, useNavigate } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { formatPrice, saleStates, serviceNames } from '../../shared/payments'
import { SaleValues } from '../../shared/SaleValues'
import { Badge } from '../../shared/ui/Badge'
import { Button, buttonClass } from '../../shared/ui/Button'
import { Confirmation } from '../../shared/ui/Confirmation'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Notice } from '../../shared/ui/Notice'
import { Pagination } from '../../shared/ui/Pagination'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { useRefund, useSaleList, type Sale } from './usePayments'

const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' })

interface SaleListProps {
	page: number
	onRefund: (sale: Sale) => void
}

export function SaleSection({ page }: { page: number }) {
	const heading = useRef<HTMLHeadingElement>(null)
	const [refunding, setRefunding] = useState<Sale | null>(null)
	const close = () => {
		flushSync(() => setRefunding(null))
		// The button that opened the dialog is gone once the refund is requested.
		if (document.activeElement === document.body) heading.current!.focus()
	}
	return (
		<section>
			<h2 ref={heading} tabIndex={-1} className="mb-4 font-semibold">Vendas</h2>
			<SaleList page={page} onRefund={setRefunding} />
			{refunding && <RefundDialog sale={refunding} onClose={close} />}
		</section>
	)
}

function SaleList({ page, onRefund }: SaleListProps) {
	const navigate = useNavigate()
	const { data, error, refetch, isPlaceholderData } = useSaleList(page)
	if (!data) return error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton rows={6} />
	const { sales, total, pageSize } = data
	if (total === 0) return <EmptyState title="Nenhuma venda" description="As vendas dos plugins pagos de todos os criadores aparecem aqui." />
	if (sales.length === 0 && !isPlaceholderData) {
		return (
			<EmptyState
				title="Nenhuma venda nesta página"
				description="As vendas mais novas ficam na primeira página."
				action={<Link to="/admin/payments" className={buttonClass({ variant: 'secondary' })}>Ver a primeira página</Link>}
			/>
		)
	}
	return (
		<>
			{error && <StaleNotice onRetry={() => void refetch()} />}
			{isPlaceholderData ? <Skeleton rows={6} /> : (
				<ul className="divide-y rounded-xl border bg-card">
					{sales.map(sale => <SaleItem key={sale.id} sale={sale} onRefund={() => onRefund(sale)} />)}
				</ul>
			)}
			{total > pageSize && (
				<div className="mt-4">
					<Pagination
						page={page}
						pageCount={Math.ceil(total / pageSize)}
						onChange={next => void navigate({ to: '/admin/payments', search: { page: next } })}
					/>
				</div>
			)}
		</>
	)
}

function SaleItem({ sale, onRefund }: { sale: Sale, onRefund: () => void }) {
	const { plugin, creator, buyer, service, status, refundStatus, refundReason } = sale
	const paidAt = sale.paidAt!
	const canRefund = (status === 'paid' || status === 'duplicate') && refundStatus !== 'requested'
	const action = refundStatus === 'waiting' ? 'Tentar o reembolso de novo' : 'Reembolsar'
	return (
		<li className="px-4 py-3 text-sm">
			<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
				<div className="min-w-0 flex-1 basis-48">
					<p className="font-medium wrap-anywhere">{plugin}</p>
					<p className="mt-0.5 text-xs text-muted-foreground">
						{serviceNames[service]}, <time dateTime={paidAt}>{date.format(new Date(paidAt))}</time>
					</p>
					<p className="mt-0.5 text-xs wrap-anywhere text-muted-foreground">Criador: {creator.name}</p>
					<p className="mt-0.5 text-xs wrap-anywhere text-muted-foreground">Comprador: {buyer.name}</p>
				</div>
				<Badge {...saleStates[status]} />
			</div>
			<SaleValues sale={sale} shareLabel="Parte do criador" />
			{refundStatus === 'requested' && <Notice tone="warning" className="mt-3">Reembolso pedido. Falta a confirmação do {serviceNames[service]}.</Notice>}
			{refundStatus === 'waiting' && <Notice tone="warning" className="mt-3">O reembolso ainda não foi feito. {refundReason}</Notice>}
			{canRefund && (
				<Button variant="secondary" size="sm" className="mt-3" aria-label={`${action}: ${plugin}, ${buyer.name}`} onClick={onRefund}>
					{action}
				</Button>
			)}
		</li>
	)
}

function RefundDialog({ sale: { id, plugin, buyer, service, amount, refunded, status }, onClose }: { sale: Sale, onClose: () => void }) {
	const { mutate, isPending, error } = useRefund()
	return (
		<Confirmation
			title={`Reembolsar a compra de ${plugin}?`}
			action="Reembolsar"
			isPending={isPending}
			error={error}
			onConfirm={() => mutate({ purchaseId: id }, { onSuccess: onClose })}
			onClose={onClose}
		>
			<p>
				Comprador: <strong className="font-medium wrap-anywhere text-foreground">{buyer.name}</strong><br />
				Valor: <strong className="font-medium text-foreground tabular-nums">{formatPrice(amount - refunded)}</strong>
			</p>
			<p>
				O pedido vai para o {serviceNames[service]} e não pode ser desfeito.
				{status === 'paid' && ' Quando ele confirmar o reembolso, o plugin sai dos bots do comprador.'}
			</p>
		</Confirmation>
	)
}
