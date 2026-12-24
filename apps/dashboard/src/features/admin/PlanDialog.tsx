import { useId, useState } from 'react'
import { errorMessage, type Outputs } from '../../shared/api'
import { Button } from '../../shared/ui/Button'
import { Dialog } from '../../shared/ui/Dialog'
import { inputClass } from '../../shared/ui/Field'
import { Notice } from '../../shared/ui/Notice'
import { usePlanChange, type User } from './useUsers'

interface PlanDialogProps {
	user: User
	plans: Outputs['billing']['plans']
	onClose: () => void
}

export function PlanDialog({ user, plans, onClose }: PlanDialogProps) {
	const { mutate, isPending, error } = usePlanChange()
	const [plan, setPlan] = useState(plans.find(({ id }) => id === user.planId)!)
	const selectId = useId()
	return (
		<Dialog title={`Mudar o plano de ${user.name}`} onClose={onClose}>
			<form
				onSubmit={event => {
					event.preventDefault()
					mutate({ userId: user.id, planId: plan.id }, { onSuccess: onClose })
				}}
			>
				<label htmlFor={selectId} className="mb-1.5 block text-sm font-medium">Plano</label>
				<select
					id={selectId}
					value={plan.id}
					className={inputClass}
					onChange={event => setPlan(plans[event.currentTarget.selectedIndex]!)}
				>
					{plans.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
				</select>
				<p className="mt-3 text-sm text-muted-foreground">
					{plan.maxMemoryMb === null
						? 'Os bots ligados reiniciam com a memória e a CPU do novo plano.'
						: 'Os bots ligados reiniciam com a CPU do novo plano e mantêm a memória que já têm.'}
					{' '}
					Os que passam dos limites do novo plano são desligados, sem perder dados.
				</p>
				{error && <Notice tone="error" className="mt-4">{errorMessage(error)}</Notice>}
				<div className="mt-6 flex flex-wrap justify-end gap-2">
					<Button variant="secondary" onClick={onClose}>Cancelar</Button>
					<Button type="submit" disabled={isPending || plan.id === user.planId}>Mudar plano</Button>
				</div>
			</form>
		</Dialog>
	)
}
