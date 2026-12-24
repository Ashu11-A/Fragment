import { Link } from '@tanstack/react-router'
import { errorMessage } from '../../shared/api'
import { MemoryField } from '../../shared/MemoryField'
import { Button, buttonClass } from '../../shared/ui/Button'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Field } from '../../shared/ui/Field'
import { Notice } from '../../shared/ui/Notice'
import { PageHeader } from '../../shared/ui/PageHeader'
import { Skeleton } from '../../shared/ui/Skeleton'
import { useBotCreation, useMemory } from './useBotList'

export function CreationScreen() {
	const { mutate, isPending, error } = useBotCreation()
	const { data: memory, error: memoryError, refetch } = useMemory()
	return (
		<div className="max-w-xl">
			<PageHeader title="Criar bot" />
			<form
				className="space-y-5"
				onSubmit={event => {
					event.preventDefault()
					const form = new FormData(event.currentTarget)
					mutate({
						name: String(form.get('name')),
						token: String(form.get('token')),
						memoryMb: memory ? Number(form.get('memoryMb')) : undefined,
					})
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
				{memory && <MemoryField memory={memory} />}
				{memory === undefined && (memoryError ? <ErrorState error={memoryError} onRetry={() => void refetch()} /> : <Skeleton rows={1} />)}
				{error && <Notice tone="error">{errorMessage(error)}</Notice>}
				<div className="flex flex-wrap gap-2">
					<Button type="submit" disabled={isPending}>Criar bot</Button>
					<Link to="/bots" className={buttonClass({ variant: 'secondary' })}>Cancelar</Link>
				</div>
			</form>
		</div>
	)
}
