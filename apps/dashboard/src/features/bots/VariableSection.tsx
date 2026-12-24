import { useState } from 'react'
import { errorMessage } from '../../shared/api'
import { Button } from '../../shared/ui/Button'
import { Dialog } from '../../shared/ui/Dialog'
import { EmptyState } from '../../shared/ui/EmptyState'
import { Notice } from '../../shared/ui/Notice'
import { VariableField } from '../plugins/VariableField'
import { isHidden, type SavedVariable, type Variable } from '../plugins/variables'
import { useBot, useBotVariable } from './useBot'
import type { InstalledPlugin } from './usePlugins'

export function VariableSection({ botId }: { botId: number }) {
	const plugins = useBot(botId).plugins.filter(({ envs }) => envs.length > 0)
	return (
		<section>
			<h2 className="font-semibold">Variáveis</h2>
			<p className="mt-1 mb-4 text-sm text-muted-foreground">Valores que os plugins do bot leem.</p>
			{plugins.length === 0 && <EmptyState title="Nenhuma variável" description="As que os plugins instalados pedem aparecem aqui." />}
			<div className="space-y-4">
				{plugins.map(plugin => (
					<div key={plugin.key} className="rounded-xl border bg-card px-4">
						<h3 className="pt-3 text-sm font-medium wrap-anywhere">Plugin {plugin.key}</h3>
						<VariableList botId={botId} plugin={plugin} />
					</div>
				))}
			</div>
		</section>
	)
}

/** Every variable that the installed version declares, with or without a value. */
export function VariableList({ botId, plugin: { key, envs } }: { botId: number, plugin: InstalledPlugin }) {
	const { variables } = useBot(botId)
	const findSaved = (name: string) => variables.find(variable => variable.plugin === key && variable.name === name)
	const [editing, setEditing] = useState<Variable | null>(null)
	const [savedName, setSavedName] = useState<string | null>(null)
	return (
		<>
			<ul className="divide-y">
				{envs.map(env => (
					<li key={env.name} className="flex items-center gap-4 py-3 text-sm">
						<div className="min-w-0 flex-1 wrap-anywhere">
							<p className="font-mono font-medium">{env.name}</p>
							<p className="mt-0.5 text-xs text-muted-foreground">{env.description}</p>
							<p className="mt-1.5">{describe(env, findSaved(env.name))}</p>
						</div>
						<Button
							variant="secondary"
							size="sm"
							aria-label={`Alterar ${env.name}, do plugin ${key}`}
							onClick={() => {
								setSavedName(null)
								setEditing(env)
							}}
						>
							Alterar
						</Button>
					</li>
				))}
			</ul>
			{savedName && <Notice tone="success" className="mb-4">Variável {savedName} salva.</Notice>}
			{editing && (
				<VariableDialog
					botId={botId}
					plugin={key}
					variable={editing}
					saved={findSaved(editing.name)}
					onSave={() => {
						setEditing(null)
						setSavedName(editing.name)
					}}
					onClose={() => setEditing(null)}
				/>
			)}
		</>
	)
}

function describe(variable: Variable, saved?: SavedVariable) {
	if (isHidden(variable, saved)) return 'Definida. O valor é secreto e não aparece.'
	if (saved?.value) return saved.value
	return variable.default ? `${variable.default} (padrão)` : 'Vazia'
}

interface VariableDialogProps {
	botId: number
	/** Key of the plugin. */
	plugin: string
	variable: Variable
	saved?: SavedVariable
	onSave: () => void
	onClose: () => void
}

function VariableDialog({ botId, plugin, variable, saved, onSave, onClose }: VariableDialogProps) {
	const { mutate, isPending, error } = useBotVariable(botId)
	return (
		<Dialog title={`Alterar ${variable.name}`} onClose={onClose}>
			<form
				className="space-y-4"
				onSubmit={event => {
					event.preventDefault()
					const value = String(new FormData(event.currentTarget).get(variable.name))
					// The field of a hidden value starts empty, and leaving it so keeps the value.
					if (!value && isHidden(variable, saved)) return onClose()
					mutate({ id: botId, plugin, name: variable.name, value }, { onSuccess: onSave })
				}}
			>
				<VariableField variable={variable} saved={saved} />
				{error && <Notice tone="error">{errorMessage(error)}</Notice>}
				<div className="flex flex-wrap justify-end gap-2 pt-2">
					<Button variant="secondary" onClick={onClose}>Cancelar</Button>
					<Button type="submit" disabled={isPending}>Salvar variável</Button>
				</div>
			</form>
		</Dialog>
	)
}
