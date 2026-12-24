import { createFileRoute } from '@tanstack/react-router'
import { failureSearch } from '../../../features/auth/failures'
import { PublishingScreen } from '../../../features/publishing/PublishingScreen'

export const Route = createFileRoute('/_session/_licensed/publishing')({
	validateSearch: failureSearch,
	component: Publishing,
})

function Publishing() {
	return <PublishingScreen failure={Route.useSearch().error} />
}
