import { createFileRoute } from '@tanstack/react-router'
import { UserScreen } from '../../../../features/admin/UserScreen'
import type { UserSearch } from '../../../../features/admin/useUsers'

export const Route = createFileRoute('/_session/_licensed/_admin/admin/users')({
	// The router reads a search made only of digits as a number.
	validateSearch: ({ search, page }: Record<string, unknown>): UserSearch => ({
		search: search === undefined ? undefined : String(search),
		page: Number.isSafeInteger(page) && Number(page) > 0 ? Number(page) : undefined,
	}),
	component: Users,
})

function Users() {
	return <UserScreen {...Route.useSearch()} />
}
