import { createFileRoute } from '@tanstack/react-router'
import { PluginScreen } from '../../../features/bots/PluginScreen'

export const Route = createFileRoute('/_session/_licensed/bots/$botId/plugins')({
	component: () => <PluginScreen botId={Route.useParams().botId} />,
})
