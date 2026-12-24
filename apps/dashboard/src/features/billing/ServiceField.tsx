import { serviceNames, type PaymentService } from '../../shared/payments'

interface ServiceFieldProps {
	services: PaymentService[]
	service: PaymentService
	onChange: (service: PaymentService) => void
}

export function ServiceField({ services, service, onChange }: ServiceFieldProps) {
	return (
		<fieldset>
			<legend className="mb-1.5 text-sm font-medium">Forma de pagamento</legend>
			<div className="divide-y rounded-md border">
				{services.map(id => (
					<label key={id} className="flex items-center gap-3 px-3 py-2 text-sm">
						<input type="radio" name="service" value={id} checked={id === service} onChange={() => onChange(id)} />
						{serviceNames[id]}
					</label>
				))}
			</div>
		</fieldset>
	)
}
