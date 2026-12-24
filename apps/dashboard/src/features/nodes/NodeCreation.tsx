import { useId, useState } from 'react'
import { errorMessage } from '../../shared/api'
import { Button } from '../../shared/ui/Button'
import { Field } from '../../shared/ui/Field'
import { Notice } from '../../shared/ui/Notice'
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
	const [copyResult, setCopyResult] = useState('')
	const commandId = useId()
	const hintId = useId()
	// The API serves this page, so the address of both is the same.
	const command = `fragment-daemon configure --api ${location.origin} --token ${token}`
	const copy = () => navigator.clipboard.writeText(command).then(
		() => setCopyResult('Copiado.'),
		() => setCopyResult('O navegador não deixou copiar. Selecione o comando e copie.'),
	)
	return (
		<>
			<label htmlFor={commandId} className="mb-1.5 block text-sm font-medium">Comando para rodar no servidor</label>
			<textarea
				id={commandId}
				readOnly
				autoFocus
				value={command}
				aria-describedby={hintId}
				className="field-sizing-content block w-full resize-none rounded-md border bg-input px-3 py-2 font-mono text-sm wrap-anywhere"
				onFocus={event => event.currentTarget.select()}
			/>
			<div id={hintId} className="mt-3 max-w-prose space-y-2 text-sm text-muted-foreground">
				<p>Depois, inicie o daemon com <code className="font-mono text-foreground">fragment-daemon run</code>. O node aparece online na lista em alguns segundos.</p>
				<p>O token não aparece de novo. Se ele se perder, exclua este node e crie outro.</p>
			</div>
			<div className="mt-5 flex flex-wrap items-center gap-2">
				{/* Browsers have no clipboard in pages opened by http, except in this machine. */}
				{isSecureContext && <Button onClick={() => void copy()}>Copiar comando</Button>}
				<Button variant="secondary" onClick={onClose}>Já guardei o comando</Button>
				<span role="status" className="text-sm">{copyResult}</span>
			</div>
		</>
	)
}
