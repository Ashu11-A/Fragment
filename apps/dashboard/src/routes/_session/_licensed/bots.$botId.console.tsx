import { createFileRoute } from '@tanstack/react-router'
import { ConsoleScreen } from '../../../features/bots/ConsoleScreen'

export const Route = createFileRoute('/_session/_licensed/bots/$botId/console')({
	component: () => <ConsoleScreen botId={Route.useParams().botId} />,
})
