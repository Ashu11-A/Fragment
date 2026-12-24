import type { AppRouter } from '@fragment/api'
import { QueryClient } from '@tanstack/react-query'
import { createTRPCClient, httpBatchLink, httpSubscriptionLink, splitLink, TRPCClientError } from '@trpc/client'
import type { inferRouterOutputs } from '@trpc/server'
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query'

export type Outputs = inferRouterOutputs<AppRouter>

/** Refusal of a route outside tRPC, with the message of the API. */
export class Refusal extends Error {
	constructor(message: string, readonly status: number) {
		super(message)
	}
}

/** The code of the API. Undefined when no answer arrived. */
const codeOf = (error: unknown) => error instanceof TRPCClientError ? (error as TRPCClientError<AppRouter>).data?.code : undefined

export const isSignedOut = (error: unknown) => codeOf(error) === 'UNAUTHORIZED' || (error instanceof Refusal && error.status === 401)
export const isNotFound = (error: unknown) => codeOf(error) === 'NOT_FOUND'

/** The API writes its messages for the user; without an answer, the browser has only a technical one. */
export function errorMessage(error: unknown) {
	if (error instanceof Refusal) return error.message
	const code = codeOf(error)
	if (!code) return 'Sem resposta do servidor. Confira sua conexão e tente de novo.'
	const { message } = error as TRPCClientError<AppRouter>
	// An input refused by its schema comes as the list of issues of Zod, in JSON.
	return code === 'BAD_REQUEST' && message.startsWith('[') ? (JSON.parse(message) as { message: string }[])[0]!.message : message
}

export const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			// One answer serves the parent route and the screen that opens right after.
			staleTime: 5_000,
			// A refusal of the API does not change by asking again.
			retry: (count, error) => count < 2 && !codeOf(error),
		},
	},
})

/** `refetchInterval` of what changes without a subscription. Before the first answer it does not repeat, because that would put the loading state over the error. */
export const pollInterval = ({ state }: { state: { data: unknown } }) => state.data ? 5_000 : false

/** Only for a mutation that chooses its route when called. Everything else goes through `api`. */
export const client = createTRPCClient<AppRouter>({
	links: [splitLink({
		condition: ({ type }) => type === 'subscription',
		true: httpSubscriptionLink({ url: '/trpc' }),
		false: httpBatchLink({ url: '/trpc' }),
	})],
})

export const api = createTRPCOptionsProxy<AppRouter>({ client, queryClient })
