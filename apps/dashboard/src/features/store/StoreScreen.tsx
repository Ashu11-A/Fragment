import { Link, useNavigate } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import { describePrice } from '../../shared/payments'
import { buttonClass } from '../../shared/ui/Button'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { PageHeader } from '../../shared/ui/PageHeader'
import { SearchForm } from '../../shared/ui/SearchForm'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { usePluginList } from './useStore'

export function StoreScreen({ search }: { search?: string }) {
	const navigate = useNavigate()
	return (
		<>
			<PageHeader title="Loja" />
			<SearchForm label="Nome do plugin" search={search} maxLength={64} onSearch={next => void navigate({ to: '/store', search: { search: next } })} />
			<Content search={search} />
		</>
	)
}

function Content({ search }: { search?: string }) {
	const { data: plugins, error, refetch } = usePluginList(search)
	if (!plugins) return error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton />
	return (
		<>
			{error && <StaleNotice onRetry={() => void refetch()} />}
			{plugins.length === 0 && (search
				? (
					<EmptyState
						title="Nenhum plugin encontrado"
						description="Confira a busca. Ela procura uma parte do nome do plugin."
						action={<Link to="/store" className={buttonClass({ variant: 'secondary' })}>Ver todos os plugins</Link>}
					/>
				)
				: <EmptyState title="Nenhum plugin publicado" description="Os plugins aparecem aqui depois de aprovados na análise." />)}
			<ul className="space-y-2">
				{plugins.map(({ key, creator, version, price }) => (
					<li key={key}>
						<Link to="/store/$key" params={{ key }} className="flex items-center gap-4 rounded-xl border bg-card px-4 py-4 transition-colors hover:bg-accent">
							<div className="min-w-0 flex-1 wrap-anywhere">
								<p className="font-medium">{key}</p>
								<p className="mt-0.5 text-sm text-muted-foreground">Por {creator}</p>
							</div>
							<div className="max-w-24 text-right text-sm wrap-anywhere tabular-nums">
								<p className="font-medium">{describePrice(price)}</p>
								<p className="mt-0.5 text-muted-foreground">{version}</p>
							</div>
							<ChevronRight className="size-4 shrink-0" aria-hidden />
						</Link>
					</li>
				))}
			</ul>
		</>
	)
}
