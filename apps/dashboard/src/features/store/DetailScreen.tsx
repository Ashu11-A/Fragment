import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { isNotFound } from '../../shared/api'
import { Button, buttonClass } from '../../shared/ui/Button'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { PageHeader } from '../../shared/ui/PageHeader'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { PermissionRows, VariableDescriptions } from '../plugins/ManifestLists'
import { usePlugin, type PluginDetail } from '../plugins/usePlugin'
import type { Variable } from '../plugins/variables'
import { InstallDialog } from './InstallDialog'

const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' })

export function DetailScreen({ pluginKey }: { pluginKey: string }) {
	const { data: plugin, error, refetch } = usePlugin(pluginKey)
	const [isInstalling, setInstalling] = useState(false)
	if (!plugin) {
		return (
			<>
				<PageHeader title={pluginKey} />
				{!error && <Skeleton />}
				{error && !isNotFound(error) && <ErrorState error={error} onRetry={() => void refetch()} />}
				{isNotFound(error) && (
					<EmptyState
						title="Plugin não encontrado"
						description="Ele não existe ou não tem uma versão publicada."
						action={<Link to="/store" className={buttonClass()}>Ir para a loja</Link>}
					/>
				)}
			</>
		)
	}
	const { creator, version, createdAt, manifest } = plugin
	return (
		<div className="max-w-3xl">
			<PageHeader title={pluginKey} actions={<Button onClick={() => setInstalling(true)}>Instalar</Button>} />
			{error && <StaleNotice onRetry={() => void refetch()} />}
			<p className="text-sm wrap-anywhere text-muted-foreground">
				Versão {version}, publicada por {creator} em {date.format(new Date(createdAt))}
			</p>
			<PermissionSection manifest={manifest} />
			<VariableSection variables={manifest.envs} />
			{isInstalling && <InstallDialog plugin={plugin} onClose={() => setInstalling(false)} />}
		</div>
	)
}

function PermissionSection({ manifest }: Pick<PluginDetail, 'manifest'>) {
	return (
		<section className="mt-8">
			<h2 className="mb-3 font-semibold">Permissões</h2>
			<dl className="divide-y rounded-xl border bg-card">
				<PermissionRows manifest={manifest} />
			</dl>
		</section>
	)
}

function VariableSection({ variables }: { variables: Variable[] }) {
	return (
		<section className="mt-8">
			<h2 className="mb-3 font-semibold">Variáveis</h2>
			{variables.length === 0 && <p className="text-sm text-muted-foreground">Este plugin não pede nenhuma.</p>}
			{variables.length > 0 && <div className="rounded-xl border bg-card"><VariableDescriptions variables={variables} /></div>}
		</section>
	)
}
