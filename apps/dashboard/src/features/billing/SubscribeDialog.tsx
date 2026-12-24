import { useState } from 'react'
import { errorMessage } from '../../shared/api'
import { formatPrice, type PaymentService } from '../../shared/payments'
import { Button } from '../../shared/ui/Button'
import { Dialog } from '../../shared/ui/Dialog'
import { Field } from '../../shared/ui/Field'
import { Notice } from '../../shared/ui/Notice'
import { useAccount } from '../auth/useAccount'
import { ServiceField } from './ServiceField'
import { useSubscribing, type Plan } from './useBilling'

export type PaidPlan = Plan & { id: Exclude<Plan['id'], 'free'> }

interface SubscribeDialogProps {
	plan: PaidPlan
	/** At least one. */
	services: PaymentService[]
	onClose: () => void
}

export function SubscribeDialog({ plan, services, onClose }: SubscribeDialogProps) {
	const { identities } = useAccount()
	const { mutate, isPending, error } = useSubscribing()
	const [service, setService] = useState(services[0]!)
	const [email, setEmail] = useState(identities.find(identity => identity.email)?.email ?? '')
	const isMercadoPago = service === 'mercadopago'
	return (
		<Dialog title={`Assinar o plano ${plan.name}`} onClose={onClose}>
			<form
				className="space-y-4"
				onSubmit={event => {
					event.preventDefault()
					mutate({ planId: plan.id, service, payerEmail: isMercadoPago ? email : undefined })
				}}
			>
				<p className="text-sm text-muted-foreground">
					{plan.price !== null && `${formatPrice(plan.price)} por mês. `}
					O pagamento é feito na página do serviço escolhido, e o plano muda depois que ele confirmar.
				</p>
				<ServiceField services={services} service={service} onChange={setService} />
				{isMercadoPago && (
					<Field
						label="E-mail da sua conta do Mercado Pago"
						hint="O Mercado Pago só aceita o pagamento da conta com este e-mail."
						type="email"
						required
						value={email}
						onChange={event => setEmail(event.currentTarget.value)}
					/>
				)}
				{error && <Notice tone="error">{errorMessage(error)}</Notice>}
				<div className="flex flex-wrap justify-end gap-2 pt-2">
					<Button variant="secondary" onClick={onClose}>Cancelar</Button>
					<Button type="submit" disabled={isPending}>Ir para o pagamento</Button>
				</div>
			</form>
		</Dialog>
	)
}
