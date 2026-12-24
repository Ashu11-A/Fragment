import { clsx } from 'clsx'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { errorMessage } from '../../shared/api'
import { Button } from '../../shared/ui/Button'
import { Confirmation } from '../../shared/ui/Confirmation'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Notice } from '../../shared/ui/Notice'
import { PageHeader } from '../../shared/ui/PageHeader'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { NodeCreation } from './NodeCreation'
import { useNodeDeletion, useNodeList, useNodeMaintenance, type Node } from './useNodes'

export function NodeScreen() {
	const [isCreating, setCreating] = useState(false)
	return (
		<>
			<PageHeader
				title="Nodes"
				actions={!isCreating && (
					<Button onClick={() => setCreating(true)}>
						<Plus className="size-4" aria-hidden />
						Criar node
					</Button>
				)}
			/>
			{isCreating && <NodeCreation onClose={() => setCreating(false)} />}
			<NodeList />
		</>
	)
}

function NodeList() {
	const { data: nodes, error, refetch } = useNodeList()
	const [deleting, setDeleting] = useState<Node | null>(null)
	if (!nodes) return error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton />
	return (
		<>
			{error && <StaleNotice onRetry={() => void refetch()} />}
			{nodes.length === 0 && (
				<EmptyState title="Nenhum node ainda" description="Os bots rodam nos nodes. Crie o primeiro e conecte um servidor a ele." />
			)}
			<ul className="space-y-2">
				{nodes.map(node => <NodeItem key={node.id} node={node} onDelete={() => setDeleting(node)} />)}
			</ul>
			{deleting && <DeletionDialog node={deleting} onClose={() => setDeleting(null)} />}
		</>
	)
}

function NodeItem({ node, onDelete }: { node: Node, onDelete: () => void }) {
	const { id, name, online, maintenance } = node
	const { mutate, isPending, error } = useNodeMaintenance()
	return (
		<li className="rounded-xl border bg-card px-4 py-4">
			<div className="flex flex-wrap items-center gap-x-6 gap-y-3">
				<div className="min-w-0 flex-1 basis-60">
					<h2 className="font-medium wrap-anywhere">{name}</h2>
					<p className="mt-0.5 text-sm text-muted-foreground tabular-nums">{describeCapacity(node)}</p>
				</div>
				<div className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
					<State label={online ? 'Online' : 'Offline'} dot={online ? 'bg-success' : 'bg-muted-foreground'} />
					{maintenance && <State label="Em manutenção" dot="bg-warning" />}
				</div>
				<div className="flex flex-wrap gap-2">
					<Button
						variant="secondary"
						size="sm"
						disabled={isPending}
						aria-label={maintenance ? `Voltar a usar ${name}` : `Pôr ${name} em manutenção`}
						onClick={() => mutate({ id, maintenance: !maintenance })}
					>
						{maintenance ? 'Voltar a usar' : 'Pôr em manutenção'}
					</Button>
					<Button variant="secondary" size="sm" aria-label={`Excluir ${name}`} onClick={onDelete}>Excluir</Button>
				</div>
			</div>
			{error && <Notice tone="error" className="mt-3">{errorMessage(error)}</Notice>}
		</li>
	)
}

function State({ label, dot }: { label: string, dot: string }) {
	return (
		<span className="inline-flex items-center gap-2">
			<span className={clsx('size-2 rounded-full', dot)} aria-hidden />
			{label}
		</span>
	)
}

function DeletionDialog({ node: { id, name }, onClose }: { node: Node, onClose: () => void }) {
	const { mutate, isPending, error } = useNodeDeletion()
	return (
		<Confirmation
			title={`Excluir o node ${name}?`}
			action="Excluir"
			isPending={isPending}
			error={error}
			onConfirm={() => mutate({ id }, { onSuccess: onClose })}
			onClose={onClose}
		>
			<p>O servidor perde o acesso ao Fragment, e o token dele deixa de valer. Um node que ainda tem bots não pode ser excluído.</p>
		</Confirmation>
	)
}

const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })

/** The node reports both numbers together, in its first connection. */
function describeCapacity({ memoryMb, cpu }: Node) {
	if (memoryMb === null || cpu === null) return 'Memória e CPU aparecem na primeira conexão'
	return `${decimal.format(memoryMb / 1024)} GB de memória · ${decimal.format(cpu)} ${cpu === 1 ? 'núcleo' : 'núcleos'} de CPU`
}
