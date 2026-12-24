import { createFileRoute } from '@tanstack/react-router'
import { AccountScreen } from '../../../features/auth/AccountScreen'
import { failureSearch } from '../../../features/auth/failures'

export const Route = createFileRoute('/_session/_licensed/account')({
	validateSearch: failureSearch,
	component: Account,
})

function Account() {
	return <AccountScreen failure={Route.useSearch().error} />
}
