import type { ReactNode } from 'react'
import type { PluginDetail } from './usePlugin'
import type { Variable } from './variables'

/** A line of a `<dl>`: side by side, or one above the other on narrow screens. */
export function DetailRow({ label, children }: { label: string, children: ReactNode }) {
	return (
		<div className="gap-4 px-4 py-3 text-sm sm:flex">
			<dt className="text-muted-foreground sm:w-52 sm:shrink-0">{label}</dt>
			<dd className="min-w-0 wrap-anywhere max-sm:mt-1">{children}</dd>
		</div>
	)
}

export function NameRow({ label, names }: { label: string, names: string[] }) {
	return (
		<DetailRow label={label}>
			{names.length === 0 ? 'Não usa' : (
				<ul className="flex flex-wrap gap-x-4 gap-y-1 font-mono">
					{names.map(name => <li key={name}>{name}</li>)}
				</ul>
			)}
		</DetailRow>
	)
}

/** Lines of what a plugin uses, for a `<dl>`. */
export function PermissionRows({ manifest }: Pick<PluginDetail, 'manifest'>) {
	const { intents, commands, events, crons, tables, dependencies } = manifest
	const needed = Object.entries(dependencies).map(([key, range]) => `${key} ${range}`)
	return (
		<>
			<NameRow label="Intents do Discord" names={intents} />
			<NameRow label="Comandos" names={commands} />
			<NameRow label="Eventos que escuta" names={events} />
			<NameRow label="Tarefas agendadas" names={crons} />
			<NameRow label="Tabelas no banco do bot" names={tables} />
			{needed.length > 0 && <NameRow label="Precisa dos plugins" names={needed} />}
		</>
	)
}

const typeNames = { string: 'Texto', number: 'Número', boolean: 'Sim ou não', secret: 'Secreta' }

/** Variables that a plugin asks for, without values. */
export function VariableDescriptions({ variables }: { variables: Variable[] }) {
	return (
		<ul className="divide-y">
			{variables.map(({ name, description, type, required, default: fallback }) => (
				<li key={name} className="px-4 py-3 text-sm wrap-anywhere">
					<p className="font-mono font-medium">{name}</p>
					<p className="mt-0.5">{description}</p>
					<p className="mt-1 text-xs text-muted-foreground">
						{typeNames[type]} · {required ? 'Obrigatória' : 'Opcional'}
						{fallback && ` · Padrão: ${fallback}`}
					</p>
				</li>
			))}
		</ul>
	)
}
