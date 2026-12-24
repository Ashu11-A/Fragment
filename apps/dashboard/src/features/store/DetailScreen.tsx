import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { isNotFound } from '../../shared/api'
import { describePrice } from '../../shared/payments'
import { Badge } from '../../shared/ui/Badge'
import { Button, buttonClass } from '../../shared/ui/Button'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { PageHeader } from '../../shared/ui/PageHeader'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { PermissionRows, VariableDescriptions } from '../plugins/ManifestLists'
import { usePlugin, type PluginDetail } from '../plugins/usePlugin'
import type { Variable } from '../plugins/variables'
import { useOwnPlugins } from '../publishing/usePublishing'
import { BuyDialog } from './BuyDialog'
import { InstallDialog } from './InstallDialog'

const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' })

export function DetailScreen({ pluginKey }: { pluginKey: string }) {
	const { data: plugin, error, refetch } = usePlugin(pluginKey)
	const [dialog, setDialog] = useState<'install' | 'buy' | null>(null)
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
	const { creator, version, createdAt, manifest, price, services, owned } = plugin
	const canBuy = !owned && services.length > 0
	return (
		<div className="max-w-3xl">
			<PageHeader
				title={pluginKey}
				// One button for both actions: it can change while a dialog is open, and the focus comes back to it.
				actions={(owned || canBuy) && <Button onClick={() => setDialog(owned ? 'install' : 'buy')}>{owned ? 'Instalar' : 'Comprar'}</Button>}
			/>
			{error && <StaleNotice onRetry={() => void refetch()} />}
			<div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1">
				<p className="text-lg font-semibold tabular-nums">{describePrice(price)}</p>
				{price > 0 && owned && <Ownership pluginKey={pluginKey} />}
			</div>
			{!owned && !canBuy && <p className="mb-2 text-sm">Os pagamentos não estão disponíveis agora, e por isso não é possível comprar este plugin.</p>}
			<p className="text-sm wrap-anywhere text-muted-foreground">
				Versão {version}, publicada por {creator} em {date.format(new Date(createdAt))}
			</p>
			<PermissionSection manifest={manifest} />
			<VariableSection variables={manifest.envs} />
			{dialog === 'install' && <InstallDialog plugin={plugin} onClose={() => setDialog(null)} />}
			{dialog === 'buy' && <BuyDialog plugin={plugin} onClose={() => setDialog(null)} />}
		</div>
	)
}

/** Why the account can install a paid plugin. */
function Ownership({ pluginKey }: { pluginKey: string }) {
	const { data: plugins, error, refetch } = useOwnPlugins()
	if (!plugins) {
		return error
			? <StaleNotice onRetry={() => void refetch()} />
			: <span role="status" aria-label="Carregando" className="h-5 w-24 rounded-md bg-card motion-safe:animate-pulse" />
	}
	return <Badge label={plugins.some(({ key }) => key === pluginKey) ? 'Seu plugin' : 'Comprado'} dot="bg-success" />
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
