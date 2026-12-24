import { createFileRoute } from '@tanstack/react-router'
import { PaymentScreen } from '../../../../features/admin/PaymentScreen'
import type { PaymentSearch } from '../../../../features/admin/usePayments'

export const Route = createFileRoute('/_session/_licensed/_admin/admin/payments')({
	validateSearch: ({ page }: Record<string, unknown>): PaymentSearch => ({
		page: Number.isSafeInteger(page) && Number(page) > 0 ? Number(page) : undefined,
	}),
	component: Payments,
})

function Payments() {
	return <PaymentScreen {...Route.useSearch()} />
}
