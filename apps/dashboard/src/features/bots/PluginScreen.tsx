import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { Button, buttonClass } from '../../shared/ui/Button'
import { Confirmation } from '../../shared/ui/Confirmation'
import { Dialog } from '../../shared/ui/Dialog'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Notice } from '../../shared/ui/Notice'
import { Skeleton } from '../../shared/ui/Skeleton'
import { PluginForm } from '../plugins/PluginForm'
import { usePlugin } from '../plugins/usePlugin'
import { StateBadge } from './StateBadge'
import { useBot } from './useBot'
import { usePluginRemoval, usePluginUpdate, type InstalledPlugin } from './usePlugins'
import { VariableList } from './VariableSection'

/** Plugin of the last action. Without a version, it was removed. */
interface Change {
	key: string
	version?: string
}

export function PluginScreen({ botId }: { botId: number }) {
	const bot = useBot(botId)
	const { plugins, status, statusReason } = bot
	const [change, setChange] = useState<Change | null>(null)
	return (
		<div className="max-w-3xl">
			<div className="mb-4 flex flex-wrap items-center justify-between gap-3">
				<div>
					<h2 className="font-semibold">Plugins</h2>
					<div role="status" className="mt-1 flex"><StateBadge state={bot} /></div>
				</div>
				{plugins.length > 0 && <StoreLink />}
			</div>
			{status === 'failed' && statusReason && !plugins.some(({ failure }) => failure === statusReason) && (
				<Notice tone="error" className="mb-4">
					<p>{statusReason}</p>
					<p className="mt-1">
						<Link to="/bots/$botId" params={{ botId }} className="text-primary-text underline underline-offset-2">Ver a atividade do bot</Link>
					</p>
				</Notice>
			)}
			{change && <ChangeNotice change={change} plugins={plugins} />}
			{plugins.length === 0 && (
				<EmptyState title="Nenhum plugin instalado" description="Escolha um na loja para dar funções ao bot." action={<StoreLink />} />
			)}
			<ul className="space-y-4">
				{plugins.map(plugin => <PluginItem key={plugin.key} botId={botId} plugin={plugin} onChange={setChange} />)}
			</ul>
		</div>
	)
}

function StoreLink() {
	return <Link to="/store" className={buttonClass({ variant: 'secondary' })}>Abrir a loja</Link>
}

function ChangeNotice({ change: { key, version }, plugins }: { change: Change, plugins: InstalledPlugin[] }) {
	if (!version) return <Notice tone="success" className="mb-4">Plugin {key} removido.</Notice>
	const isCurrent = plugins.some(plugin => plugin.key === key && plugin.version === version && !plugin.failure)
	if (!isCurrent) return null
	return <Notice tone="success" className="mb-4">Plugin {key} na versão {version}. Se o bot não iniciar com ela, ele volta à anterior.</Notice>
}

interface PluginActionProps {
	botId: number
	plugin: InstalledPlugin
	onChange: (change: Change) => void
}

function PluginItem({ botId, plugin, onChange }: PluginActionProps) {
	const { key, version, newerVersion, withdrawn, envs } = plugin
	const [dialog, setDialog] = useState<'update' | 'removal' | null>(null)
	const close = () => setDialog(null)
	const finish = (change: Change) => {
		close()
		onChange(change)
	}
	return (
		<li className="rounded-xl border bg-card">
			<div className="flex flex-wrap items-center justify-between gap-3 p-4">
				<div className="min-w-0 wrap-anywhere">
					<h3 className="font-medium">{key}</h3>
					<p className="mt-0.5 text-sm text-muted-foreground tabular-nums">
						Versão {version}
						{newerVersion && ` · ${newerVersion} disponível`}
					</p>
				</div>
				<div className="flex flex-wrap gap-2">
					{newerVersion && <Button size="sm" aria-label={`Atualizar ${key} para a versão ${newerVersion}`} onClick={() => setDialog('update')}>Atualizar</Button>}
					<Button variant="secondary" size="sm" aria-label={`Remover ${key}`} onClick={() => setDialog('removal')}>Remover</Button>
				</div>
			</div>
			{withdrawn && (
				<Notice tone="warning" className="mx-4 mb-4">
					A versão {version} foi retirada da loja. Ela continua rodando neste bot, mas não pode mais ser instalada.
				</Notice>
			)}
			<FailureNotice plugin={plugin} />
			{envs.length > 0 && (
				<div className="border-t px-4">
					<h4 className="pt-3 text-sm font-medium">Variáveis</h4>
					<VariableList botId={botId} plugin={plugin} />
				</div>
			)}
			{dialog === 'update' && <UpdateDialog botId={botId} plugin={plugin} onChange={finish} onClose={close} />}
			{dialog === 'removal' && <RemovalDialog botId={botId} plugin={plugin} onChange={finish} onClose={close} />}
		</li>
	)
}

/** Without a newer version, the bot may still be trying this one, so the text does not say that it already returned. */
function FailureNotice({ plugin: { version, newerVersion, failure } }: { plugin: InstalledPlugin }) {
	if (!failure) return null
	return (
		<Notice tone="error" className="mx-4 mb-4">
			<p className="font-medium">
				{newerVersion ? `A atualização falhou, e o bot voltou à versão ${version}.` : 'A última mudança de versão falhou. O bot volta sozinho à versão anterior.'}
			</p>
			<p className="mt-1">Motivo: {failure}</p>
		</Notice>
	)
}

function UpdateDialog({ botId, plugin: { key, version }, onChange, onClose }: PluginActionProps & { onClose: () => void }) {
	const { variables } = useBot(botId)
	const { data: newest, error, refetch } = usePlugin(key)
	const { mutate, isPending, error: refusal } = usePluginUpdate(botId)
	return (
		<Dialog title={`Atualizar ${key}`} onClose={onClose}>
			{!newest && (error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton />)}
			{newest && (
				<PluginForm
					botId={botId}
					variables={variables}
					plugin={newest}
					action="Atualizar"
					isPending={isPending}
					error={refusal}
					onSubmit={input => mutate(input, { onSuccess: () => onChange({ key, version: newest.version }) })}
					onClose={onClose}
				>
					<p>
						O plugin passa da versão {version} para a {newest.version}, e o bot reinicia. Se não conseguir iniciar com ela, ele volta à versão atual, com os dados de antes.
					</p>
					<p className="mt-2">
						<Link to="/store/$key" params={{ key }} className="text-primary-text underline underline-offset-2">Ver as permissões da versão nova</Link>
					</p>
				</PluginForm>
			)}
		</Dialog>
	)
}

function RemovalDialog({ botId, plugin: { key }, onChange, onClose }: PluginActionProps & { onClose: () => void }) {
	const { mutate, isPending, error } = usePluginRemoval(botId)
	return (
		<Confirmation
			title={`Remover o plugin ${key}?`}
			action="Remover"
			isPending={isPending}
			error={error}
			onConfirm={() => mutate({ id: botId, plugin: key }, { onSuccess: () => onChange({ key }) })}
			onClose={onClose}
		>
			<p>O bot reinicia sem o plugin. As tabelas e as variáveis dele continuam guardadas no bot e voltam a ser usadas se você instalar o plugin de novo.</p>
		</Confirmation>
	)
}
