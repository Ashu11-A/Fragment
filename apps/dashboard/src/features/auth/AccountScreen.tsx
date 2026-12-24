import { PageHeader } from '../../shared/ui/PageHeader'
import { IdentitySection } from './IdentitySection'
import { KeySection } from './KeySection'
import { PlanSection } from './PlanSection'
import { SessionSection } from './SessionSection'

export function AccountScreen({ failure }: { failure?: string }) {
	return (
		<>
			<PageHeader title="Conta" />
			<div className="max-w-3xl space-y-10">
				<IdentitySection failure={failure} />
				<PlanSection />
				<KeySection />
				<SessionSection />
			</div>
		</>
	)
}
