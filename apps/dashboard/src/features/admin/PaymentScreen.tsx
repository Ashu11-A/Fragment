import { PageHeader } from '../../shared/ui/PageHeader'
import { BalanceSection } from './BalanceSection'
import { PayoutSection } from './PayoutSection'
import { SaleSection } from './SaleSection'
import type { PaymentSearch } from './usePayments'

export function PaymentScreen({ page = 1 }: PaymentSearch) {
	return (
		<>
			<PageHeader title="Pagamentos" />
			<div className="max-w-3xl space-y-8">
				<BalanceSection />
				<PayoutSection />
				<SaleSection page={page} />
			</div>
		</>
	)
}
