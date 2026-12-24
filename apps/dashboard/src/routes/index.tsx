import { createFileRoute, redirect } from '@tanstack/react-router'

/** The API sends the browser here after a login. */
export const Route = createFileRoute('/')({
	beforeLoad: () => {
		throw redirect({ to: '/bots', replace: true })
	},
})
