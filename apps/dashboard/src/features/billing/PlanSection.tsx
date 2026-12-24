import { clsx } from 'clsx'
import { useState } from 'react'
import { formatMemory } from '../../shared/memory'
import { formatPrice, type PaymentService } from '../../shared/payments'
import { Button } from '../../shared/ui/Button'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { useAccount } from '../auth/useAccount'
import { SubscribeDialog, type PaidPlan } from './SubscribeDialog'
import { SubscriptionCard } from './SubscriptionCard'
import { usePaymentServices, usePlans, useSubscription, type Plan } from './useBilling'

const limit = (value: number | null) => value ?? 'sem limite'

const rows: { label: string, describe: (plan: Plan) => string | number }[] = [
	{ label: 'Preço por mês', describe: ({ price }) => price === null ? 'preço ainda não definido' : formatPrice(price) },
	{ label: 'Bots', describe: ({ maxBots }) => limit(maxBots) },
	{ label: 'Plugins gratuitos por bot', describe: ({ maxPlugins }) => limit(maxPlugins) },
	{ label: 'Memória por bot', describe: ({ memoryMb, maxMemoryMb }) => maxMemoryMb === null ? formatMemory(memoryMb) : `até ${formatMemory(maxMemoryMb)}` },
	{ label: 'Memória total dos bots ligados', describe: ({ totalMemoryMb }) => totalMemoryMb === null ? 'sem limite separado' : formatMemory(totalMemoryMb) },
	{ label: 'CPU por bot', describe: ({ cpu }) => cpu === 1 ? '1 núcleo' : `${cpu} núcleos` },
]

export function PlanSection() {
	return (
		<section>
			<h2 id="plan" className="mb-4 font-semibold">Plano</h2>
			<Content />
		</section>
	)
}

function Content() {
	const plans = usePlans()
	const subscription = useSubscription()
	const services = usePaymentServices()
	const error = plans.error ?? subscription.error ?? services.error
	const retry = () => {
		void plans.refetch()
		void subscription.refetch()
		void services.refetch()
	}
	if (!plans.data || subscription.data === undefined || !services.data) return error ? <ErrorState error={error} onRetry={retry} /> : <Skeleton />
	return (
		<>
			{error && <StaleNotice onRetry={retry} />}
			{subscription.data && <SubscriptionCard subscription={subscription.data} plans={plans.data} />}
			<PlanTable plans={plans.data} />
			{!subscription.data && <Offer plans={plans.data} services={services.data} />}
		</>
	)
}

function PlanTable({ plans }: { plans: Plan[] }) {
	const { planId } = useAccount()
	const cellClass = (plan: Plan) => clsx('p-2 sm:px-4', plan.id === planId && 'bg-secondary')
	return (
		<div className="overflow-hidden rounded-xl border bg-card">
			<table aria-labelledby="plan" className="w-full table-fixed text-left text-xs sm:text-sm">
				<thead>
					<tr className="align-top">
						<td className="p-2 sm:px-4" />
						{plans.map(plan => (
							<th key={plan.id} scope="col" className={cellClass(plan)}>
								{plan.name}
								{plan.id === planId && <span className="block font-medium text-primary-text">Seu plano</span>}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{rows.map(({ label, describe }) => (
						<tr key={label} className="border-t align-top">
							<th scope="row" className="p-2 font-normal text-muted-foreground sm:px-4">{label}</th>
							{plans.map(plan => <td key={plan.id} className={cellClass(plan)}>{describe(plan)}</td>)}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	)
}

function Offer({ plans, services }: { plans: Plan[], services: PaymentService[] }) {
	const [chosen, setChosen] = useState<PaidPlan | null>(null)
	if (services.length === 0) return <p className="mt-4 text-sm text-muted-foreground">Os pagamentos não estão disponíveis agora, e por isso não é possível assinar um plano.</p>
	return (
		<div className="mt-4 flex flex-wrap gap-2">
			{plans.filter((plan): plan is PaidPlan => plan.id !== 'free').map(plan => (
				<Button key={plan.id} variant="secondary" onClick={() => setChosen(plan)}>Assinar {plan.name}</Button>
			))}
			{chosen && <SubscribeDialog plan={chosen} services={services} onClose={() => setChosen(null)} />}
		</div>
	)
}
