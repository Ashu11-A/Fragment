import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import type { Outputs } from '../../shared/api'
import { Button, buttonClass } from '../../shared/ui/Button'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { PageHeader } from '../../shared/ui/PageHeader'
import { Pagination } from '../../shared/ui/Pagination'
import { SearchForm } from '../../shared/ui/SearchForm'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { services } from '../auth/services'
import { usePlans } from '../billing/useBilling'
import { PlanDialog } from './PlanDialog'
import { useUserList, type User, type UserSearch } from './useUsers'

export function UserScreen(search: UserSearch) {
	const navigate = useNavigate()
	return (
		<>
			<PageHeader title="Usuários" />
			<SearchForm label="Nome ou e-mail" search={search.search} maxLength={320} onSearch={next => void navigate({ to: '/admin/users', search: { search: next } })} />
			<Content {...search} />
		</>
	)
}

function Content({ search, page = 1 }: UserSearch) {
	const navigate = useNavigate()
	const users = useUserList({ search, page })
	const plans = usePlans()
	const error = users.error ?? plans.error
	const retry = () => {
		void users.refetch()
		void plans.refetch()
	}
	if (!users.data || !plans.data) return error ? <ErrorState error={error} onRetry={retry} /> : <Skeleton rows={6} />
	const { total, pageSize } = users.data
	if (users.data.users.length === 0 && !users.isPlaceholderData) {
		return (
			<EmptyState
				title="Nenhum usuário encontrado"
				description="Confira a busca. Ela procura uma parte do nome ou do e-mail."
				action={<Link to="/admin/users" className={buttonClass({ variant: 'secondary' })}>Ver todos os usuários</Link>}
			/>
		)
	}
	return (
		<>
			{error && <StaleNotice onRetry={retry} />}
			{users.isPlaceholderData ? <Skeleton rows={6} /> : (
				<>
					<p className="mb-3 text-sm text-muted-foreground tabular-nums">{total === 1 ? '1 usuário' : `${total} usuários`}</p>
					<UserList users={users.data.users} plans={plans.data} />
				</>
			)}
			{total > pageSize && (
				<div className="mt-4">
					<Pagination
						page={page}
						pageCount={Math.ceil(total / pageSize)}
						onChange={next => void navigate({ to: '/admin/users', search: { search, page: next } })}
					/>
				</div>
			)}
		</>
	)
}

function UserList({ users, plans }: { users: User[], plans: Outputs['billing']['plans'] }) {
	const [changing, setChanging] = useState<User | null>(null)
	return (
		<>
			<ul className="divide-y rounded-xl border bg-card">
				{users.map(user => (
					<li key={user.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
						<div className="min-w-0 flex-1 basis-full sm:basis-48">
							<p className="font-medium wrap-anywhere">{user.name}</p>
							{user.identities.map(({ service, email }) => (
								<p key={service} className="mt-0.5 text-xs wrap-anywhere text-muted-foreground">
									{services.find(({ id }) => id === service)!.name}: {email ?? 'sem e-mail verificado'}
								</p>
							))}
						</div>
						<span className="flex-1 sm:w-24 sm:flex-none">{plans.find(({ id }) => id === user.planId)!.name}</span>
						<Button variant="secondary" size="sm" aria-label={`Mudar o plano de ${user.name}`} onClick={() => setChanging(user)}>
							Mudar plano
						</Button>
					</li>
				))}
			</ul>
			{changing && <PlanDialog user={changing} plans={plans} onClose={() => setChanging(null)} />}
		</>
	)
}
