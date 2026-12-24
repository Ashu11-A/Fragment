import { useState } from 'react'
import { errorMessage, type Outputs } from '../../shared/api'
import { Button } from '../../shared/ui/Button'
import { Dialog } from '../../shared/ui/Dialog'
import { EmptyState } from '../../shared/ui/EmptyState'
import { Field } from '../../shared/ui/Field'
import { Notice } from '../../shared/ui/Notice'
import { useBot, useBotVariable } from './useBot'

type Variable = Outputs['bots']['get']['variables'][number]

export function VariableSection({ botId }: { botId: number }) {
	const { variables } = useBot(botId)
	const [editing, setEditing] = useState<Variable | 'new' | null>(null)
	const [savedName, setSavedName] = useState<string | null>(null)
	const edit = (target: Variable | 'new') => {
		setSavedName(null)
		setEditing(target)
	}
	return (
		<section>
			<div className="mb-4 flex flex-wrap items-center justify-between gap-3">
				<div>
					<h2 className="font-semibold">Variáveis</h2>
					<p className="mt-1 text-sm text-muted-foreground">Valores que os plugins do bot leem.</p>
				</div>
				<Button variant="secondary" onClick={() => edit('new')}>Adicionar variável</Button>
			</div>
			{savedName && <Notice tone="success" className="mb-4">Variável {savedName} salva.</Notice>}
			{variables.length === 0
				? <EmptyState title="Nenhuma variável" description="Adicione as que o plugin pede para funcionar." />
				: (
					<ul className="divide-y rounded-xl border bg-card">
						{variables.map(variable => (
							<li key={`${variable.plugin}/${variable.name}`} className="flex items-center gap-4 px-4 py-3 text-sm">
								<div className="min-w-0 flex-1">
									<p className="font-mono font-medium wrap-anywhere">{variable.name}</p>
									<p className="mt-0.5 text-xs text-muted-foreground">Plugin {variable.plugin}</p>
									<p className="mt-1.5 wrap-anywhere">
										{variable.secret ? 'Definida. O valor é secreto e não aparece.' : variable.value || 'Vazia'}
									</p>
								</div>
								<Button variant="secondary" size="sm" aria-label={`Alterar ${variable.name}, do plugin ${variable.plugin}`} onClick={() => edit(variable)}>
									Alterar
								</Button>
							</li>
						))}
					</ul>
				)}
			{editing && (
				<VariableDialog
					botId={botId}
					variable={editing === 'new' ? undefined : editing}
					onSave={name => {
						setEditing(null)
						setSavedName(name)
					}}
					onClose={() => setEditing(null)}
				/>
			)}
		</section>
	)
}

interface VariableDialogProps {
	botId: number
	/** The one to replace. Without it, the dialog creates one. */
	variable?: Variable
	onSave: (name: string) => void
	onClose: () => void
}

function VariableDialog({ botId, variable, onSave, onClose }: VariableDialogProps) {
	const { mutate, isPending, error } = useBotVariable(botId)
	const [isSecret, setSecret] = useState(variable?.secret ?? false)
	return (
		<Dialog title={variable ? `Alterar ${variable.name}` : 'Adicionar variável'} onClose={onClose}>
			<form
				className="space-y-4"
				onSubmit={event => {
					event.preventDefault()
					const form = new FormData(event.currentTarget)
					const name = String(form.get('name'))
					mutate(
						{ id: botId, plugin: String(form.get('plugin')), name, value: String(form.get('value')), secret: isSecret },
						{ onSuccess: () => onSave(name) },
					)
				}}
			>
				<Field
					label="Chave do plugin"
					name="plugin"
					required
					readOnly={Boolean(variable)}
					defaultValue={variable?.plugin}
					autoComplete="off"
					hint={variable ? undefined : 'Como em base ou meu-plugin.'}
				/>
				<Field label="Nome" name="name" required readOnly={Boolean(variable)} defaultValue={variable?.name} autoComplete="off" className="font-mono" />
				<Field
					label={variable ? 'Novo valor' : 'Valor'}
					name="value"
					type={isSecret ? 'password' : 'text'}
					required={isSecret}
					defaultValue={variable?.value ?? ''}
					autoComplete={isSecret ? 'new-password' : 'off'}
					hint={variable?.secret ? 'Substitui o valor atual, que não pode ser visto.' : undefined}
				/>
				<label className="flex items-start gap-2 text-sm">
					<input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={isSecret} onChange={event => setSecret(event.target.checked)} />
					<span>Secreta: depois de salvo, o valor não aparece mais.</span>
				</label>
				{error && <Notice tone="error">{errorMessage(error)}</Notice>}
				<div className="flex flex-wrap justify-end gap-2 pt-2">
					<Button variant="secondary" onClick={onClose}>Cancelar</Button>
					<Button type="submit" disabled={isPending}>Salvar variável</Button>
				</div>
			</form>
		</Dialog>
	)
}
