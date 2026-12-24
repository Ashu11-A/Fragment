import { formatPrice } from './payments'

interface SaleValuesProps {
	sale: { amount: number, fee: number, share: number, refunded: number }
	shareLabel: string
}

export function SaleValues({ sale: { amount, fee, share, refunded }, shareLabel }: SaleValuesProps) {
	const values = [
		{ label: 'Valor', cents: amount },
		{ label: 'Taxa do Fragment', cents: fee },
		{ label: refunded > 0 ? `${shareLabel} antes do reembolso` : shareLabel, cents: share },
		...refunded > 0 ? [{ label: 'Reembolso', cents: refunded }] : [],
	]
	return (
		<dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2">
			{values.map(({ label, cents }) => (
				<div key={label}>
					<dt className="text-xs text-muted-foreground">{label}</dt>
					<dd className="mt-0.5 tabular-nums">{formatPrice(cents)}</dd>
				</div>
			))}
		</dl>
	)
}
