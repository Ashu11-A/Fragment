import { Link, linkOptions, Outlet } from '@tanstack/react-router'
import { ErrorState } from '../../shared/ui/ErrorState'
import { PageHeader } from '../../shared/ui/PageHeader'
import { Skeleton } from '../../shared/ui/Skeleton'
import { useBotLoading } from './useBot'

const tabsOf = (botId: number) => [
	{ link: linkOptions({ to: '/bots/$botId', params: { botId }, activeOptions: { exact: true } }), label: 'Visão geral' },
	{ link: linkOptions({ to: '/bots/$botId/settings', params: { botId } }), label: 'Configuração' },
	{ link: linkOptions({ to: '/bots/$botId/console', params: { botId } }), label: 'Console' },
]

/** Frame of the screens of a bot, which open only after it arrives. */
export function BotScreen({ botId }: { botId: number }) {
	const { data: bot, error, refetch } = useBotLoading(botId)
	if (!bot) {
		return (
			<>
				<PageHeader title="Bot" />
				{error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton />}
			</>
		)
	}
	return (
		<>
			<PageHeader title={bot.name} />
			<nav aria-label="Seções do bot" className="mb-6 flex gap-1 border-b">
				{tabsOf(botId).map(({ link, label }) => (
					<Link
						key={label}
						{...link}
						className="-mb-px border-b-2 px-3 py-2 text-sm transition-colors"
						activeProps={{ className: 'border-primary-text font-medium text-foreground' }}
						inactiveProps={{ className: 'border-transparent text-muted-foreground hover:text-foreground' }}
					>
						{label}
					</Link>
				))}
			</nav>
			<Outlet />
		</>
	)
}
