import { QueryClientProvider } from '@tanstack/react-query'
import { createRouter, RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { routeTree } from './routeTree.gen'
import { isSignedOut, queryClient } from './shared/api'
import { ErrorState } from './shared/ui/ErrorState'
import { Skeleton } from './shared/ui/Skeleton'
import './shared/ui/theme.css'

const router = createRouter({
	routeTree,
	defaultPendingMs: 200,
	defaultPendingComponent: () => <div className="p-6"><Skeleton /></div>,
	defaultErrorComponent: ({ error }) => <div className="p-6"><ErrorState error={error} onRetry={() => void router.invalidate()} /></div>,
	// An unknown address below a known one is also a screen that does not exist.
	notFoundMode: 'root',
})

declare module '@tanstack/react-router' {
	interface Register {
		router: typeof router
	}
}

/** The session can end with a screen open: whatever call finds out leads to the login. */
const leaveSignedOut = (event: { type: string, action?: { type: string, error?: unknown } }) => {
	if (event.type === 'updated' && event.action?.type === 'error' && isSignedOut(event.action.error)) void router.navigate({ to: '/login' })
}
queryClient.getQueryCache().subscribe(leaveSignedOut)
queryClient.getMutationCache().subscribe(leaveSignedOut)

createRoot(document.getElementById('root')!).render(
	<StrictMode>
		<QueryClientProvider client={queryClient}>
			<RouterProvider router={router} />
		</QueryClientProvider>
	</StrictMode>,
)
