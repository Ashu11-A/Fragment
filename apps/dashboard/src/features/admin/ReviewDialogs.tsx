import { useEffect, useId, useRef } from 'react'
import { errorMessage } from '../../shared/api'
import { Button } from '../../shared/ui/Button'
import { Confirmation } from '../../shared/ui/Confirmation'
import { Dialog } from '../../shared/ui/Dialog'
import { Notice } from '../../shared/ui/Notice'
import { useApproval, useRefusal, type Submission } from './useSubmissions'

interface ReviewDialogProps {
	submission: Submission
	/** Receives what to say in the list. */
	onFinish: (result: string) => void
	onClose: () => void
}

export function ApprovalDialog({ submission: { id, plugin, version, sha256 }, onFinish, onClose }: ReviewDialogProps) {
	const { mutate, isPending, error } = useApproval()
	return (
		<Confirmation
			title={`Aprovar ${plugin} ${version}?`}
			action="Aprovar"
			variant="primary"
			isPending={isPending}
			error={error}
			onConfirm={() => mutate({ id }, { onSuccess: () => onFinish(`${plugin} ${version} aprovado. A versão já está na loja.`) })}
			onClose={onClose}
		>
			<p>A versão é assinada e entra na loja. O código dela roda dentro dos bots e pode ler o token de cada um.</p>
			<p>Arquivo: <span className="font-mono text-xs wrap-anywhere text-foreground">{sha256}</span></p>
		</Confirmation>
	)
}

export function RefusalDialog({ submission: { id, plugin, version }, onFinish, onClose }: ReviewDialogProps) {
	const { mutate, isPending, error } = useRefusal()
	const field = useRef<HTMLTextAreaElement>(null)
	const reasonId = useId()
	const hintId = useId()
	// `autoFocus` acts before the dialog opens, and the dialog then moves the focus to its first button.
	useEffect(() => field.current!.focus(), [])
	return (
		<Dialog title={`Recusar ${plugin} ${version}?`} onClose={onClose}>
			<form
				onSubmit={event => {
					event.preventDefault()
					const reason = String(new FormData(event.currentTarget).get('reason'))
					mutate({ id, reason }, { onSuccess: () => onFinish(`${plugin} ${version} recusado. O criador já pode ler o motivo.`) })
				}}
			>
				<label htmlFor={reasonId} className="mb-1.5 block text-sm font-medium">Motivo</label>
				<textarea
					ref={field}
					id={reasonId}
					name="reason"
					required
					maxLength={2000}
					rows={5}
					aria-describedby={hintId}
					className="block w-full resize-y rounded-md border bg-input px-3 py-2 text-sm"
				/>
				<p id={hintId} className="mt-1.5 text-xs text-muted-foreground">O criador lê este texto na área de publicação. Diga o que ele precisa mudar.</p>
				{error && <Notice tone="error" className="mt-4">{errorMessage(error)}</Notice>}
				<div className="mt-6 flex flex-wrap justify-end gap-2">
					<Button variant="secondary" onClick={onClose}>Cancelar</Button>
					<Button type="submit" variant="destructive" disabled={isPending}>Recusar</Button>
				</div>
			</form>
		</Dialog>
	)
}
