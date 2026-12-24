import type { ReactNode } from 'react'
import { errorMessage } from '../../shared/api'
import { Button } from '../../shared/ui/Button'
import { Notice } from '../../shared/ui/Notice'
import type { PluginDetail } from './usePlugin'
import { VariableField } from './VariableField'
import { visibleValue, type SavedVariable } from './variables'

interface PluginFormProps {
	botId: number
	/** Of every plugin of the bot. */
	variables: SavedVariable[]
	plugin: PluginDetail
	/** What happens to the bot. */
	children: ReactNode
	/** The verb of the button, as in "Instalar". */
	action: string
	isPending: boolean
	/** Of the last attempt. */
	error: unknown
	onSubmit: (input: { id: number, plugin: string, version: string, variables: Record<string, string> }) => void
	onClose: () => void
}

/** Variables that the version asks for, and the confirmation of an installation or update. */
export function PluginForm({ botId, variables, plugin: { key, version, manifest: { envs } }, children, action, isPending, error, onSubmit, onClose }: PluginFormProps) {
	const findSaved = (name: string) => variables.find(variable => variable.plugin === key && variable.name === name)
	return (
		<form
			className="space-y-4"
			onSubmit={event => {
				event.preventDefault()
				const form = new FormData(event.currentTarget)
				// What did not change stays out: the browser does not have the secret values to send them back.
				const changed = envs.filter(env => form.get(env.name) !== visibleValue(env, findSaved(env.name)))
				onSubmit({ id: botId, plugin: key, version, variables: Object.fromEntries(changed.map(({ name }) => [name, String(form.get(name))])) })
			}}
		>
			{envs.map(env => <VariableField key={env.name} variable={env} saved={findSaved(env.name)} />)}
			<div className="text-sm wrap-anywhere text-muted-foreground">{children}</div>
			{Boolean(error) && <Notice tone="error">{errorMessage(error)}</Notice>}
			<div className="flex flex-wrap justify-end gap-2 pt-2">
				<Button variant="secondary" onClick={onClose}>Cancelar</Button>
				<Button type="submit" disabled={isPending}>{action}</Button>
			</div>
		</form>
	)
}
