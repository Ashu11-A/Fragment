import { createFileRoute, redirect } from '@tanstack/react-router'
import { api, isSignedOut, queryClient } from '../shared/api'

/** The screens below open only with a session, and get the account in the context. */
export const Route = createFileRoute('/_session')({
	beforeLoad: async () => {
		try {
			return { account: await queryClient.ensureQueryData(api.auth.current.queryOptions()) }
		} catch (error) {
			throw isSignedOut(error) ? redirect({ to: '/login' }) : error
		}
	},
})
