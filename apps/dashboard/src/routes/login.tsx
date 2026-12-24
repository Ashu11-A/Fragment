import { createFileRoute } from '@tanstack/react-router'
import { failureSearch } from '../features/auth/failures'
import { LoginScreen } from '../features/auth/LoginScreen'

export const Route = createFileRoute('/login')({
	validateSearch: failureSearch,
	component: Login,
})

function Login() {
	return <LoginScreen failure={Route.useSearch().error} />
}
