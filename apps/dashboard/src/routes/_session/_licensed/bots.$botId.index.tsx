import { createFileRoute } from '@tanstack/react-router'
import { OverviewScreen } from '../../../features/bots/OverviewScreen'

export const Route = createFileRoute('/_session/_licensed/bots/$botId/')({
	component: () => <OverviewScreen botId={Route.useParams().botId} />,
})
