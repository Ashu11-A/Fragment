import { clsx } from 'clsx'
import type { Outputs } from '../../shared/api'
import { formatMemory } from '../../shared/memory'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Skeleton } from '../../shared/ui/Skeleton'
import { useAccount, usePlans } from './useAccount'

type Plan = Outputs['billing']['plans'][number]

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const limit = (value: number | null) => value ?? 'sem limite'

const rows: { label: string, describe: (plan: Plan) => string | number }[] = [
	{ label: 'Preço por mês', describe: ({ price }) => price === null ? 'preço ainda não definido' : currency.format(price / 100) },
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
			<PlanTable />
		</section>
	)
}

function PlanTable() {
	const { planId } = useAccount()
	const { data: plans, error, refetch } = usePlans()
	if (!plans) return error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton />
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
