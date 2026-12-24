import { createFileRoute, Link } from '@tanstack/react-router'
import { buttonClass } from '../../../shared/ui/Button'
import { EmptyState } from '../../../shared/ui/EmptyState'

/** For who is not an administrator, the screens below do not load, so they ask the API for nothing. */
export const Route = createFileRoute('/_session/_licensed/_admin')({
	beforeLoad: ({ context: { account } }) => {
		if (!account.admin) throw new Error('Not an administrator')
	},
	errorComponent: AccessDenied,
})

function AccessDenied() {
	return (
		<>
			<title>Acesso negado · Fragment</title>
			<EmptyState
				heading="h1"
				title="Acesso negado"
				description="Só um administrador pode abrir esta tela."
				action={<Link to="/bots" className={buttonClass()}>Ir para os bots</Link>}
			/>
		</>
	)
}
