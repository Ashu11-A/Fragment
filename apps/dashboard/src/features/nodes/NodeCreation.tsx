import { useId } from 'react'
import { errorMessage } from '../../shared/api'
import { Button } from '../../shared/ui/Button'
import { Field } from '../../shared/ui/Field'
import { Notice } from '../../shared/ui/Notice'
import { OneTimeText } from '../../shared/OneTimeText'
import { useNodeCreation } from './useNodes'

/** Part of the page and not a dialog, because a click outside a dialog would lose the token. */
export function NodeCreation({ onClose }: { onClose: () => void }) {
	const { mutate, data: created, variables, isPending, error } = useNodeCreation()
	const titleId = useId()
	return (
		<section aria-labelledby={titleId} className="mb-6 rounded-xl border bg-card p-4 sm:p-6">
			<h2 id={titleId} className="mb-4 font-semibold wrap-anywhere">{created ? `Conectar ${variables!.name}` : 'Criar node'}</h2>
			{created ? <Connection token={created.token} onClose={onClose} /> : (
				<form
					className="max-w-xl space-y-5"
					onSubmit={event => {
						event.preventDefault()
						mutate({ name: String(new FormData(event.currentTarget).get('name')) })
					}}
				>
					<Field label="Nome" name="name" required maxLength={64} autoComplete="off" autoFocus hint="Identifica o servidor nesta lista." />
					{error && <Notice tone="error">{errorMessage(error)}</Notice>}
					<div className="flex flex-wrap gap-2">
						<Button type="submit" disabled={isPending}>Criar node</Button>
						<Button variant="secondary" onClick={onClose}>Cancelar</Button>
					</div>
				</form>
			)}
		</section>
	)
}

function Connection({ token, onClose }: { token: string, onClose: () => void }) {
	return (
		<OneTimeText
			label="Comando para rodar no servidor"
			// The API serves this page, so the address of both is the same.
			text={`runuser -u fragment -- fragment-daemon configure --api ${location.origin} --token=${token}`}
			copyLabel="Copiar comando"
			closeLabel="Já guardei o comando"
			onClose={onClose}
		>
			<p>Rode como root, depois de instalar o daemon pela seção de nodes de <Code>docs/deploy.md</Code>. Em seguida, inicie o serviço com <Code>systemctl enable --now fragment-daemon</Code>. O node aparece online na lista em alguns segundos.</p>
			<p>O token não aparece de novo. Se ele se perder, exclua este node e crie outro.</p>
		</OneTimeText>
	)
}

function Code({ children }: { children: string }) {
	return <code className="font-mono text-foreground">{children}</code>
}
