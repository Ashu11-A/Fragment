import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { buttonClass } from '../../shared/ui/Button'
import { Dialog } from '../../shared/ui/Dialog'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Notice } from '../../shared/ui/Notice'
import { Select } from '../../shared/ui/Select'
import { Skeleton } from '../../shared/ui/Skeleton'
import { useBotLoading } from '../bots/useBot'
import { useBotList } from '../bots/useBotList'
import { PluginForm } from '../plugins/PluginForm'
import type { PluginDetail } from '../plugins/usePlugin'
import { useInstallation } from './useStore'

interface InstallDialogProps {
	plugin: PluginDetail
	onClose: () => void
}

export function InstallDialog({ plugin, onClose }: InstallDialogProps) {
	return (
		<Dialog title={`Instalar ${plugin.key} ${plugin.version}`} onClose={onClose}>
			<Content plugin={plugin} onClose={onClose} />
		</Dialog>
	)
}

function Content({ plugin, onClose }: InstallDialogProps) {
	const { data: bots, error, refetch } = useBotList()
	const [chosenId, setChosenId] = useState<number | null>(null)
	if (!bots) return error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton />
	const [first] = bots
	if (!first) {
		return (
			<EmptyState
				title="Você ainda não tem um bot"
				description="Crie um bot para instalar plugins nele."
				action={<Link to="/bots/new" className={buttonClass()}>Criar bot</Link>}
			/>
		)
	}
	const botId = chosenId ?? first.id
	return (
		<div className="space-y-4">
			<Notice tone="warning">
				O plugin roda dentro do bot e pode ler o token dele. Instale só se você confia em {plugin.creator}, que publicou este plugin.
			</Notice>
			<Select label="Bot" value={botId} onChange={event => setChosenId(Number(event.target.value))}>
				{bots.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
			</Select>
			<Installation key={botId} botId={botId} plugin={plugin} onClose={onClose} />
		</div>
	)
}

function Installation({ botId, plugin, onClose }: InstallDialogProps & { botId: number }) {
	const { data: bot, error, refetch } = useBotLoading(botId)
	const { mutate, isPending, error: refusal } = useInstallation()
	if (!bot) return error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton rows={2} />
	const installed = bot.plugins.find(({ key }) => key === plugin.key)
	// The answer with the new plugin arrives before the screen changes.
	if (installed && !isPending) {
		return (
			<>
				<p className="text-sm wrap-anywhere">Este bot já tem o plugin, na versão {installed.version}.</p>
				<Link to="/bots/$botId/plugins" params={{ botId }} className={buttonClass({ variant: 'secondary' })}>Ver os plugins do bot</Link>
			</>
		)
	}
	return (
		<PluginForm botId={botId} variables={bot.variables} plugin={plugin} action="Instalar" isPending={isPending} error={refusal} onSubmit={mutate} onClose={onClose}>
			<p>O bot reinicia para carregar o plugin. Se não conseguir iniciar com ele, o plugin sai do bot.</p>
		</PluginForm>
	)
}
