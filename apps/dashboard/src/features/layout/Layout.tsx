import { Outlet } from '@tanstack/react-router'
import { clsx } from 'clsx'
import { Menu as MenuIcon, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../shared/ui/Button'
import { Dialog } from '../../shared/ui/Dialog'
import { Menu } from './Menu'
import { useSidebar } from './useSidebar'

/** Wide screens have a sidebar that can be hidden; narrow ones open the same menu over the page. */
export function Layout() {
	const { isOpen, setOpen } = useSidebar()
	const [isDrawerOpen, setDrawerOpen] = useState(false)
	return (
		<div className="flex min-h-dvh">
			{isOpen && (
				<aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col bg-sidebar md:flex">
					<div className="flex h-12 items-center justify-between border-b pr-1.5 pl-4">
						<span className="font-semibold">Fragment</span>
						<Button variant="ghost" size="icon" aria-label="Esconder o menu" onClick={() => setOpen(false)}>
							<PanelLeftClose className="size-4" aria-hidden />
						</Button>
					</div>
					<Menu />
				</aside>
			)}
			<div className="min-w-0 flex-1">
				<header className={clsx('sticky top-0 z-10 flex h-12 items-center gap-1 border-b bg-sidebar px-1.5', isOpen && 'md:hidden')}>
					<Button variant="ghost" size="icon" className="md:hidden" aria-label="Abrir o menu" onClick={() => setDrawerOpen(true)}>
						<MenuIcon className="size-4" aria-hidden />
					</Button>
					<Button variant="ghost" size="icon" className="max-md:hidden" aria-label="Mostrar o menu" onClick={() => setOpen(true)}>
						<PanelLeftOpen className="size-4" aria-hidden />
					</Button>
					<span className="font-semibold">Fragment</span>
				</header>
				<main className="mx-auto max-w-6xl px-4 py-6 md:px-8">
					<Outlet />
				</main>
			</div>
			{isDrawerOpen && (
				<Dialog title="Menu" side="left" onClose={() => setDrawerOpen(false)}>
					<Menu onNavigate={() => setDrawerOpen(false)} />
				</Dialog>
			)}
		</div>
	)
}
