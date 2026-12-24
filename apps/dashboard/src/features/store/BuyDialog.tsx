import { useState } from 'react'
import { errorMessage } from '../../shared/api'
import { formatPrice } from '../../shared/payments'
import { Button } from '../../shared/ui/Button'
import { Dialog } from '../../shared/ui/Dialog'
import { Notice } from '../../shared/ui/Notice'
import { ServiceField } from '../billing/ServiceField'
import type { PluginDetail } from '../plugins/usePlugin'
import { useBuying } from './useStore'

interface BuyDialogProps {
	/** With at least one service. */
	plugin: PluginDetail
	onClose: () => void
}

export function BuyDialog({ plugin: { key, price, services }, onClose }: BuyDialogProps) {
	const { mutate, isPending, error } = useBuying()
	const [service, setService] = useState(services[0]!)
	return (
		<Dialog title={`Comprar ${key}`} onClose={onClose}>
			<form
				className="space-y-4"
				onSubmit={event => {
					event.preventDefault()
					mutate({ key, service })
				}}
			>
				<p className="text-sm text-muted-foreground">
					{formatPrice(price)}, em um pagamento único. O pagamento é feito na página do serviço escolhido, e o plugin pode ser instalado depois que ele confirmar.
				</p>
				<ServiceField services={services} service={service} onChange={setService} />
				{error && <Notice tone="error">{errorMessage(error)}</Notice>}
				<div className="flex flex-wrap justify-end gap-2 pt-2">
					<Button variant="secondary" onClick={onClose}>Cancelar</Button>
					<Button type="submit" disabled={isPending}>Ir para o pagamento</Button>
				</div>
			</form>
		</Dialog>
	)
}
