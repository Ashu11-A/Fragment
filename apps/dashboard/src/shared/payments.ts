import type { Outputs } from './api'

export type PaymentService = Outputs['billing']['services'][number]
type SaleStatus = Outputs['billing']['purchases'][number]['status']

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export const formatPrice = (cents: number) => currency.format(cents / 100)

export const describePrice = (cents: number) => cents === 0 ? 'Gratuito' : formatPrice(cents)

export const serviceNames: Record<PaymentService, string> = {
	stripe: 'Stripe',
	mercadopago: 'Mercado Pago',
}

/** For a `Badge`, as the buyer, the creator and the administrators see a sale. */
export const saleStates: Record<SaleStatus, { label: string, dot: string }> = {
	pending: { label: 'Pendente', dot: 'bg-warning' },
	paid: { label: 'Paga', dot: 'bg-success' },
	failed: { label: 'Não aprovada', dot: 'bg-destructive-text' },
	refunded: { label: 'Reembolsada', dot: 'bg-muted-foreground' },
	disputed: { label: 'Contestada', dot: 'bg-destructive-text' },
	duplicate: { label: 'Repetida', dot: 'bg-warning' },
}
