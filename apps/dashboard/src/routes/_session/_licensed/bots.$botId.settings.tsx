import { createFileRoute } from '@tanstack/react-router'
import { SettingsScreen } from '../../../features/bots/SettingsScreen'

export const Route = createFileRoute('/_session/_licensed/bots/$botId/settings')({
	component: () => <SettingsScreen botId={Route.useParams().botId} />,
})
