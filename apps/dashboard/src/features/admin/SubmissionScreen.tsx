import { useState } from 'react'
import { Button } from '../../shared/ui/Button'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Notice } from '../../shared/ui/Notice'
import { PageHeader } from '../../shared/ui/PageHeader'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { DetailRow, NameRow, PermissionRows, VariableDescriptions } from '../plugins/ManifestLists'
import { ApprovalDialog, RefusalDialog } from './ReviewDialogs'
import { useSubmissions, type Submission } from './useSubmissions'

const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
const kilobytes = new Intl.NumberFormat('pt-BR', { style: 'unit', unit: 'kilobyte', maximumFractionDigits: 1 })

type Decision = 'approval' | 'refusal'

export function SubmissionScreen() {
	return (
		<div className="max-w-3xl">
			<PageHeader title="Análise de plugins" />
			<SubmissionList />
		</div>
	)
}

/** The dialog stays here and not in the item, because the item leaves the list with the decision. */
function SubmissionList() {
	const { data: submissions, error, refetch } = useSubmissions()
	const [open, setOpen] = useState<{ submission: Submission, decision: Decision } | null>(null)
	const [result, setResult] = useState('')
	if (!submissions) return error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton />
	const close = () => setOpen(null)
	const finish = (text: string) => {
		close()
		setResult(text)
	}
	return (
		<>
			{error && <StaleNotice onRetry={() => void refetch()} />}
			{result && <Notice key={result} tone="success" className="mb-4">{result}</Notice>}
			{submissions.length === 0 && <EmptyState title="Nada para analisar" description="As versões que os criadores enviarem aparecem aqui." />}
			<ul className="space-y-4">
				{submissions.map(submission => (
					<SubmissionItem key={submission.id} submission={submission} onDecide={decision => setOpen({ submission, decision })} />
				))}
			</ul>
			{open?.decision === 'approval' && <ApprovalDialog submission={open.submission} onFinish={finish} onClose={close} />}
			{open?.decision === 'refusal' && <RefusalDialog submission={open.submission} onFinish={finish} onClose={close} />}
		</>
	)
}

function SubmissionItem({ submission, onDecide }: { submission: Submission, onDecide: (decision: Decision) => void }) {
	const { plugin, version, creator, size, sha256, manifest, createdAt } = submission
	return (
		<li className="rounded-xl border bg-card">
			<h2 className="px-4 py-3 font-semibold wrap-anywhere">{plugin} {version}</h2>
			<dl className="divide-y border-t">
				<DetailRow label="Criador">{creator}</DetailRow>
				<DetailRow label="Enviada em"><time dateTime={createdAt}>{dateTime.format(new Date(createdAt))}</time></DetailRow>
				<DetailRow label="Tamanho">{kilobytes.format(size / 1000)}</DetailRow>
				<DetailRow label="sha256"><span className="font-mono">{sha256}</span></DetailRow>
				<NameRow label="SDK" names={[manifest.sdk]} />
				<PermissionRows manifest={manifest} />
				<NameRow label="Botões, menus e modais" names={manifest.components.map(({ type, id }) => `${type}: ${id}`)} />
				{manifest.envs.length === 0 && <NameRow label="Variáveis" names={[]} />}
			</dl>
			{manifest.envs.length > 0 && (
				<div className="border-t">
					<h3 className="px-4 pt-3 text-sm text-muted-foreground">Variáveis</h3>
					<VariableDescriptions variables={manifest.envs} />
				</div>
			)}
			<div className="flex flex-wrap gap-2 border-t p-4">
				<Button aria-label={`Aprovar ${plugin} ${version}`} onClick={() => onDecide('approval')}>Aprovar</Button>
				<Button variant="secondary" aria-label={`Recusar ${plugin} ${version}`} onClick={() => onDecide('refusal')}>Recusar</Button>
			</div>
		</li>
	)
}
