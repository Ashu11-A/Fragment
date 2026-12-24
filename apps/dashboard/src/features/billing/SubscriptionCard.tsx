import { useState } from 'react'
import { formatPrice, serviceNames } from '../../shared/payments'
import { Badge } from '../../shared/ui/Badge'
import { Button } from '../../shared/ui/Button'
import { Confirmation } from '../../shared/ui/Confirmation'
import { useCancellation, type Plan, type Subscription } from './useBilling'

const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' })

interface SubscriptionProps {
	subscription: Subscription
	plans: Plan[]
}

/** A cancelled subscription keeps the status that it had. */
function describe({ cancelledAt, status }: Subscription) {
	if (cancelledAt) return { label: 'Cancelada', dot: 'bg-muted-foreground', dateLabel: 'Fim do plano' }
	if (status === 'late') return { label: 'Renovação atrasada', dot: 'bg-warning', dateLabel: 'Renovação prevista para' }
	return { label: 'Ativa', dot: 'bg-success', dateLabel: 'Próxima renovação' }
}

export function SubscriptionCard({ subscription, plans }: SubscriptionProps) {
	const [isCancelling, setCancelling] = useState(false)
	const { planId, service, price, cancelledAt } = subscription
	const paidUntil = subscription.paidUntil!
	const { label, dot, dateLabel } = describe(subscription)
	return (
		<div className="mb-4 rounded-xl border bg-card p-4 text-sm">
			<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
				<h3 className="font-medium">Assinatura do plano {nameOf(plans, planId)}</h3>
				<Badge label={label} dot={dot} />
			</div>
			<dl className="mt-4 flex flex-wrap gap-x-12 gap-y-4">
				<div>
					<dt className="text-muted-foreground">Preço por mês</dt>
					<dd className="mt-0.5 font-medium tabular-nums">{formatPrice(price)}</dd>
				</div>
				<div>
					<dt className="text-muted-foreground">Serviço</dt>
					<dd className="mt-0.5 font-medium">{serviceNames[service]}</dd>
				</div>
				<div>
					<dt className="text-muted-foreground">{dateLabel}</dt>
					<dd className="mt-0.5 font-medium"><time dateTime={paidUntil}>{date.format(new Date(paidUntil))}</time></dd>
				</div>
			</dl>
			<p className="mt-4 text-muted-foreground">Você pode escolher outro plano depois do fim desta assinatura.</p>
			{!cancelledAt && <Button variant="secondary" className="mt-4" onClick={() => setCancelling(true)}>Cancelar assinatura</Button>}
			{isCancelling && <CancellationDialog subscription={subscription} plans={plans} onClose={() => setCancelling(false)} />}
		</div>
	)
}

function CancellationDialog({ subscription, plans, onClose }: SubscriptionProps & { onClose: () => void }) {
	const { mutate, isPending, error } = useCancellation()
	const plan = nameOf(plans, subscription.planId)
	const free = nameOf(plans, 'free')
	const paidUntil = new Date(subscription.paidUntil!)
	return (
		<Confirmation
			title={`Cancelar a assinatura do plano ${plan}?`}
			action="Cancelar assinatura"
			isPending={isPending}
			error={error}
			onConfirm={() => mutate(undefined, { onSuccess: onClose })}
			onClose={onClose}
		>
			{/* Only a late renewal is past the paid period, and then nothing holds the plan after the cancellation. */}
			<p>
				{paidUntil > new Date()
					? `O plano ${plan} fica até ${date.format(paidUntil)}. Depois, a conta volta ao plano ${free}.`
					: `O período pago terminou em ${date.format(paidUntil)}. Com o cancelamento, a conta volta logo ao plano ${free}.`}
			</p>
			<p>Os bots ligados que passarem dos limites do plano {free} serão desligados, sem perder dados.</p>
		</Confirmation>
	)
}

const nameOf = (plans: Plan[], planId: Plan['id']) => plans.find(({ id }) => id === planId)!.name
