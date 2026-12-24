import { createFileRoute, redirect } from '@tanstack/react-router'
import { ReturnScreen, type ReturnSearch } from '../../../features/billing/ReturnScreen'

export const Route = createFileRoute('/_session/_licensed/billing')({
	validateSearch: ({ checkout, plugin }: Record<string, unknown>): ReturnSearch => ({
		checkout: checkout === 'success' || checkout === 'cancelled' ? checkout : undefined,
		plugin: typeof plugin === 'string' ? plugin : undefined,
	}),
	beforeLoad: ({ search }) => {
		if (!search.checkout) throw redirect({ to: '/account', replace: true })
	},
	component: () => <ReturnScreen {...Route.useSearch()} />,
})
