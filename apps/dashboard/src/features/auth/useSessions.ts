import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { api, queryClient, type Outputs } from '../../shared/api'

export type Session = Outputs['auth']['sessions'][number]

export function useSessions() {
	return useQuery(api.auth.sessions.queryOptions())
}

/** Ending the current session is the sign-out. */
export function useSessionEnding({ id, current }: Session) {
	const navigate = useNavigate()
	return useMutation(api.auth.endSession.mutationOptions({
		onSuccess: async () => {
			if (current) await navigate({ to: '/login' })
			else queryClient.setQueryData(api.auth.sessions.queryKey(), sessions => sessions?.filter(session => session.id !== id))
		},
	}))
}
