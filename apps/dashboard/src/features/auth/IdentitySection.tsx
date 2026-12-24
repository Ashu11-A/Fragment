import { useState } from 'react'
import { Button, buttonClass } from '../../shared/ui/Button'
import { Confirmation } from '../../shared/ui/Confirmation'
import { Notice } from '../../shared/ui/Notice'
import { failureText } from './failures'
import { ServiceIcon, services, type ServiceId } from './services'
import { useAccount, useUnlinking } from './useAccount'

/** `failure` is the code of a link that did not work. */
export function IdentitySection({ failure }: { failure?: string }) {
	const { identities } = useAccount()
	const [unlinking, setUnlinking] = useState<ServiceId | null>(null)
	const canUnlink = identities.length > 1
	return (
		<section>
			<h2 className="font-semibold">Logins vinculados</h2>
			<p className="mt-1 text-sm text-muted-foreground">
				{canUnlink ? 'Qualquer um deles entra nesta conta.' : 'O único login da conta não pode ser desvinculado.'}
			</p>
			{failure !== undefined && <Notice tone="error" className="mt-4">{failureText(failure)}</Notice>}
			<ul className="mt-4 divide-y rounded-xl border bg-card">
				{identities.map(({ service, email }) => (
					<li key={service} className="flex items-center gap-3 px-4 py-3 text-sm">
						<ServiceIcon id={service} />
						<div className="min-w-0 flex-1">
							<p className="font-medium">{nameOf(service)}</p>
							<p className="mt-0.5 text-xs wrap-anywhere text-muted-foreground">{email ?? 'Sem e-mail verificado'}</p>
						</div>
						{canUnlink && (
							<Button variant="secondary" size="sm" aria-label={`Desvincular ${nameOf(service)}`} onClick={() => setUnlinking(service)}>
								Desvincular
							</Button>
						)}
					</li>
				))}
			</ul>
			{services.filter(({ id }) => !identities.some(({ service }) => service === id)).map(({ id, name }) => (
				<a key={id} href={`/auth/${id}/link`} className={`mt-4 ${buttonClass({ variant: 'secondary' })}`}>
					<ServiceIcon id={id} />
					Vincular {name}
				</a>
			))}
			{unlinking && <UnlinkingDialog service={unlinking} onClose={() => setUnlinking(null)} />}
		</section>
	)
}

function UnlinkingDialog({ service, onClose }: { service: ServiceId, onClose: () => void }) {
	const { mutate, isPending, error } = useUnlinking()
	return (
		<Confirmation
			title={`Desvincular o login do ${nameOf(service)}?`}
			action="Desvincular"
			isPending={isPending}
			error={error}
			onConfirm={() => mutate({ service }, { onSuccess: onClose })}
			onClose={onClose}
		>
			<p>Ele deixa de entrar nesta conta. Os bots e o plano continuam nela, e o outro login ainda funciona.</p>
		</Confirmation>
	)
}

const nameOf = (service: ServiceId) => services.find(({ id }) => id === service)!.name
