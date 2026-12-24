import { createFileRoute, notFound } from '@tanstack/react-router'
import { BotScreen } from '../../../features/bots/BotScreen'

export const Route = createFileRoute('/_session/_licensed/bots/$botId')({
	params: {
		parse: ({ botId }) => ({ botId: Number(botId) }),
		stringify: ({ botId }) => ({ botId: String(botId) }),
	},
	beforeLoad: ({ params }) => {
		if (!Number.isSafeInteger(params.botId)) throw notFound()
	},
	component: () => <BotScreen botId={Route.useParams().botId} />,
})
