import { Plus } from 'lucide-react'
import { useId, useState } from 'react'
import { errorMessage } from '../../shared/api'
import { Button } from '../../shared/ui/Button'
import { Confirmation } from '../../shared/ui/Confirmation'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Field } from '../../shared/ui/Field'
import { Notice } from '../../shared/ui/Notice'
import { OneTimeText } from '../../shared/OneTimeText'
import { Select } from '../../shared/ui/Select'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { useAccount } from './useAccount'
import { useKeyCreation, useKeyRevocation, useKeys, type Key } from './useKeys'

const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' })

const scopes: Record<Key['scope'], string> = {
	'plugins:publish': 'Enviar plugins para análise',
	'runtime:publish': 'Registrar versões do bot',
}

export function KeySection() {
	const [isCreating, setCreating] = useState(false)
	return (
		<section>
			<div className="mb-4 flex flex-wrap items-center justify-between gap-3">
				<div className="min-w-0">
					<h2 className="font-semibold">Chaves da CLI</h2>
					<p className="mt-1 text-sm text-muted-foreground">Deixam a linha de comando e a CI publicarem em seu nome, sem login.</p>
				</div>
				{!isCreating && (
					<Button variant="secondary" onClick={() => setCreating(true)}>
						<Plus className="size-4" aria-hidden />
						Criar chave
					</Button>
				)}
			</div>
			{isCreating && <KeyCreation onClose={() => setCreating(false)} />}
			<KeyList />
		</section>
	)
}

function KeyCreation({ onClose }: { onClose: () => void }) {
	const { mutate, data: created, variables, isPending, error } = useKeyCreation()
	const { admin } = useAccount()
	const titleId = useId()
	return (
		<section aria-labelledby={titleId} className="mb-4 rounded-xl border bg-card p-4 sm:p-6">
			<h3 id={titleId} className="mb-4 font-semibold wrap-anywhere">{created ? `Guardar a chave ${variables!.name}` : 'Criar chave'}</h3>
			{created ? <CreatedKey secret={created.key} scope={variables!.scope} onClose={onClose} /> : (
				<form
					className="max-w-xl space-y-5"
					onSubmit={event => {
						event.preventDefault()
						const values = new FormData(event.currentTarget)
						mutate({ name: String(values.get('name')), scope: admin ? values.get('scope') as Key['scope'] : 'plugins:publish' })
					}}
				>
					<Field label="Nome" name="name" required maxLength={64} autoComplete="off" autoFocus hint="Diz onde a chave fica, como Notebook ou GitHub Actions." />
					{admin && (
						<Select label="O que a chave pode fazer" name="scope">
							{Object.entries(scopes).map(([scope, label]) => <option key={scope} value={scope}>{label}</option>)}
						</Select>
					)}
					{error && <Notice tone="error">{errorMessage(error)}</Notice>}
					<div className="flex flex-wrap gap-2">
						<Button type="submit" disabled={isPending}>Criar chave</Button>
						<Button variant="secondary" onClick={onClose}>Cancelar</Button>
					</div>
				</form>
			)}
		</section>
	)
}

function CreatedKey({ secret, scope, onClose }: { secret: string, scope: Key['scope'], onClose: () => void }) {
	return (
		<OneTimeText label="Chave" text={secret} copyLabel="Copiar chave" closeLabel="Já guardei a chave" onClose={onClose}>
			{scope === 'plugins:publish'
				? <p>Coloque em <code className="font-mono text-foreground">FRAGMENT_KEY</code>, no arquivo .env do plugin, e não envie esse arquivo ao repositório.</p>
				: <p>Guarde nos segredos da CI que publica a imagem do bot.</p>}
			<p>A chave não aparece de novo. Se ela se perder, revogue esta e crie outra.</p>
		</OneTimeText>
	)
}

function KeyList() {
	const { data: keys, error, refetch } = useKeys()
	const [revoking, setRevoking] = useState<Key | null>(null)
	if (!keys) return error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton />
	return (
		<>
			{error && <StaleNotice onRetry={() => void refetch()} />}
			{keys.length === 0 && <EmptyState title="Nenhuma chave" description="Crie uma para publicar plugins pela linha de comando." />}
			{keys.length > 0 && (
				<ul className="divide-y rounded-xl border bg-card">
					{keys.map(key => (
						<li key={key.id} className="flex items-center gap-4 px-4 py-3 text-sm">
							<div className="min-w-0 flex-1 wrap-anywhere">
								<p className="font-medium">{key.name}</p>
								<p className="mt-0.5">{scopes[key.scope]} <span className="font-mono text-xs text-muted-foreground">{key.scope}</span></p>
								<p className="mt-0.5 text-xs text-muted-foreground">
									Criada em <time dateTime={key.createdAt}>{date.format(new Date(key.createdAt))}</time>
								</p>
							</div>
							<Button variant="secondary" size="sm" aria-label={`Revogar ${key.name}`} onClick={() => setRevoking(key)}>Revogar</Button>
						</li>
					))}
				</ul>
			)}
			{revoking && <RevocationDialog revoked={revoking} onClose={() => setRevoking(null)} />}
		</>
	)
}

function RevocationDialog({ revoked: { id, name }, onClose }: { revoked: Key, onClose: () => void }) {
	const { mutate, isPending, error } = useKeyRevocation()
	return (
		<Confirmation
			title={`Revogar a chave ${name}?`}
			action="Revogar"
			isPending={isPending}
			error={error}
			onConfirm={() => mutate({ id }, { onSuccess: onClose })}
			onClose={onClose}
		>
			<p>Quem usa esta chave para de conseguir publicar na hora. O que ela já publicou continua como está.</p>
			<p>Isso não pode ser desfeito.</p>
		</Confirmation>
	)
}
