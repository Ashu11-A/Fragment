import { useRef } from 'react'
import { errorMessage } from '../../shared/api'
import { Button } from '../../shared/ui/Button'
import { Field } from '../../shared/ui/Field'
import { Notice } from '../../shared/ui/Notice'
import { useSubmission } from './usePublishing'

export function SubmissionForm() {
	const input = useRef<HTMLInputElement>(null)
	const { mutate, reset, isPending, data: sent, error } = useSubmission()
	return (
		<form
			className="rounded-xl border bg-card p-4"
			onSubmit={event => {
				event.preventDefault()
				const form = event.currentTarget
				mutate(input.current!.files![0]!, { onSuccess: () => form.reset() })
			}}
		>
			<h2 className="font-semibold">Enviar versão</h2>
			<p className="mt-1 mb-4 text-sm text-muted-foreground">
				O plugin e o número da versão vêm do próprio arquivo. A versão entra na loja depois que um administrador aprovar.
			</p>
			<Field
				ref={input}
				label="Arquivo do plugin"
				hint="O .js que o comando de build cria na pasta dist, com até 8 MB."
				type="file"
				accept=".js"
				required
				disabled={isPending}
				onChange={reset}
				className="leading-8 file:mr-3 file:font-medium file:text-primary-text"
			/>
			<Button type="submit" className="mt-4" disabled={isPending}>{isPending ? 'Verificando o arquivo…' : 'Enviar para análise'}</Button>
			{sent && <Notice tone="success" className="mt-4">Versão {sent.version} de {sent.key} enviada para análise.</Notice>}
			{error && <Notice tone="error" className="mt-4">{errorMessage(error)}</Notice>}
		</form>
	)
}
