import { Link } from '@tanstack/react-router'
import { ChevronRight, Plus } from 'lucide-react'
import { buttonClass } from '../../shared/ui/Button'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { PageHeader } from '../../shared/ui/PageHeader'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { StateBadge } from './StateBadge'
import { useBotList } from './useBotList'

export function ListScreen() {
	const { data: bots } = useBotList()
	return (
		<>
			<PageHeader title="Bots" actions={Boolean(bots?.length) && <CreationLink />} />
			<Content />
		</>
	)
}

function Content() {
	const { data: bots, error, refetch } = useBotList()
	if (!bots) return error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton />
	return (
		<>
			{error && <StaleNotice onRetry={() => void refetch()} />}
			{bots.length === 0 && (
				<EmptyState title="Nenhum bot ainda" description="Crie o primeiro com um nome e o token do Discord." action={<CreationLink />} />
			)}
			<ul className="space-y-2">
				{bots.map(bot => (
					<li key={bot.id}>
						<Link
							to="/bots/$botId"
							params={{ botId: bot.id }}
							className="flex items-center gap-4 rounded-xl border bg-card px-4 py-4 transition-colors hover:bg-accent"
						>
							<span className="min-w-0 flex-1 font-medium wrap-anywhere">{bot.name}</span>
							<StateBadge state={bot} />
							<ChevronRight className="size-4 shrink-0" aria-hidden />
						</Link>
					</li>
				))}
			</ul>
		</>
	)
}

function CreationLink() {
	return (
		<Link to="/bots/new" className={buttonClass()}>
			<Plus className="size-4" aria-hidden />
			Criar bot
		</Link>
	)
}
