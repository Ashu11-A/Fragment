import { createFileRoute } from '@tanstack/react-router'
import { StoreScreen } from '../../../features/store/StoreScreen'

export const Route = createFileRoute('/_session/_licensed/store/')({
	// The router reads a search made only of digits as a number.
	validateSearch: ({ search }: Record<string, unknown>): { search?: string } => ({ search: search === undefined ? undefined : String(search) }),
	component: () => <StoreScreen {...Route.useSearch()} />,
})
