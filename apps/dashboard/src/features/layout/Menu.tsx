import { Link, linkOptions } from '@tanstack/react-router'
import { Bot, CircleUser, ClipboardCheck, Container, HandCoins, Server, Store, Upload, Users } from 'lucide-react'
import { Avatar } from '../../shared/ui/Avatar'
import { useAccount } from '../auth/useAccount'

const personal = [
	{ link: linkOptions({ to: '/bots' }), label: 'Bots', Icon: Bot },
	{ link: linkOptions({ to: '/store' }), label: 'Loja', Icon: Store },
	{ link: linkOptions({ to: '/publishing' }), label: 'Publicação', Icon: Upload },
	{ link: linkOptions({ to: '/account' }), label: 'Conta', Icon: CircleUser },
]

const administration = [
	{ link: linkOptions({ to: '/admin/nodes' }), label: 'Nodes', Icon: Server },
	{ link: linkOptions({ to: '/admin/users' }), label: 'Usuários', Icon: Users },
	{ link: linkOptions({ to: '/admin/payments' }), label: 'Pagamentos', Icon: HandCoins },
	{ link: linkOptions({ to: '/admin/submissions' }), label: 'Análise de plugins', Icon: ClipboardCheck },
	{ link: linkOptions({ to: '/admin/runtimes' }), label: 'Versões do bot', Icon: Container },
]

/** Content of the sidebar and of the drawer of narrow screens. */
export function Menu({ onNavigate }: { onNavigate?: () => void }) {
	const account = useAccount()
	return (
		<>
			<nav aria-label="Principal" className="flex-1 space-y-6 overflow-y-auto p-2" onClick={onNavigate}>
				<MenuList items={personal} />
				{account.admin && (
					<div>
						<p id="administration" className="mb-1 px-2 text-xs font-medium text-muted-foreground">Administração</p>
						<MenuList items={administration} labelledBy="administration" />
					</div>
				)}
			</nav>
			<div className="flex items-center gap-2 border-t p-3">
				<Avatar name={account.name} url={account.avatarUrl} />
				<span className="min-w-0 truncate text-sm font-medium">{account.name}</span>
			</div>
		</>
	)
}

function MenuList({ items, labelledBy }: { items: typeof personal | typeof administration, labelledBy?: string }) {
	return (
		<ul aria-labelledby={labelledBy} className="space-y-0.5">
			{items.map(({ link, label, Icon }) => (
				<li key={label}>
					<Link
						{...link}
						className="flex items-center gap-2 rounded-md px-2 py-2 text-sm transition-colors"
						activeProps={{ className: 'bg-sidebar-active font-medium text-foreground' }}
						inactiveProps={{ className: 'text-muted-foreground hover:bg-accent hover:text-foreground' }}
					>
						<Icon className="size-4" aria-hidden />
						{label}
					</Link>
				</li>
			))}
		</ul>
	)
}
