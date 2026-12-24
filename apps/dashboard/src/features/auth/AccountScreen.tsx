import { PageHeader } from '../../shared/ui/PageHeader'
import { PlanSection } from '../billing/PlanSection'
import { PurchaseSection } from '../billing/PurchaseSection'
import { IdentitySection } from './IdentitySection'
import { KeySection } from './KeySection'
import { SessionSection } from './SessionSection'

export function AccountScreen({ failure }: { failure?: string }) {
	return (
		<>
			<PageHeader title="Conta" />
			<div className="max-w-3xl space-y-10">
				<IdentitySection failure={failure} />
				<PlanSection />
				<PurchaseSection />
				<KeySection />
				<SessionSection />
			</div>
		</>
	)
}
