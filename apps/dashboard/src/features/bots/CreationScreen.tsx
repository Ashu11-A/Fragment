import { Link } from '@tanstack/react-router'
import { errorMessage } from '../../shared/api'
import { Button, buttonClass } from '../../shared/ui/Button'
import { Field } from '../../shared/ui/Field'
import { Notice } from '../../shared/ui/Notice'
import { PageHeader } from '../../shared/ui/PageHeader'
import { useBotCreation } from './useBotList'

export function CreationScreen() {
	const { mutate, isPending, error } = useBotCreation()
	return (
		<div className="max-w-xl">
			<PageHeader title="Criar bot" />
			<form
				className="space-y-5"
				onSubmit={event => {
					event.preventDefault()
					const form = new FormData(event.currentTarget)
					mutate({ name: String(form.get('name')), token: String(form.get('token')) })
				}}
			>
				<Field label="Nome" name="name" required autoComplete="off" hint="Só identifica o bot aqui. O nome no Discord não muda." />
				<Field
					label="Token do Discord"
					name="token"
					type="password"
					required
					autoComplete="new-password"
					hint="Fica na página Bot da sua aplicação, no portal de desenvolvedores do Discord. Depois de salvo, ele não aparece mais."
				/>
				{error && <Notice tone="error">{errorMessage(error)}</Notice>}
				<div className="flex flex-wrap gap-2">
					<Button type="submit" disabled={isPending}>Criar bot</Button>
					<Link to="/bots" className={buttonClass({ variant: 'secondary' })}>Cancelar</Link>
				</div>
			</form>
		</div>
	)
}
