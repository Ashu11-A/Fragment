import { Link, linkOptions, Outlet } from '@tanstack/react-router'
import { isNotFound } from '../../shared/api'
import { buttonClass } from '../../shared/ui/Button'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { PageHeader } from '../../shared/ui/PageHeader'
import { Skeleton } from '../../shared/ui/Skeleton'
import { useBotLoading } from './useBot'

const tabsOf = (botId: number) => [
	{ link: linkOptions({ to: '/bots/$botId', params: { botId }, activeOptions: { exact: true } }), label: 'Visão geral' },
	{ link: linkOptions({ to: '/bots/$botId/plugins', params: { botId } }), label: 'Plugins' },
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
				{!error && <Skeleton />}
				{error && !isNotFound(error) && <ErrorState error={error} onRetry={() => void refetch()} />}
				{isNotFound(error) && (
					<EmptyState
						title="Bot não encontrado"
						description="Ele não existe ou pertence a outra conta."
						action={<Link to="/bots" className={buttonClass()}>Ver meus bots</Link>}
					/>
				)}
			</>
		)
	}
	return (
		<>
			<PageHeader title={bot.name} />
			<nav aria-label="Seções do bot" className="mb-6 flex border-b max-sm:justify-between sm:gap-1">
				{tabsOf(botId).map(({ link, label }) => (
					<Link
						key={label}
						{...link}
						className="-mb-px border-b-2 px-1 py-2 sm:px-3 text-sm transition-colors"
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
