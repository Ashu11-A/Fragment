import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { buttonClass } from '../../shared/ui/Button'
import { ErrorState } from '../../shared/ui/ErrorState'
import { PageHeader } from '../../shared/ui/PageHeader'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { useConfirmation } from './useBilling'

const LATE_MS = 60_000

export interface ReturnSearch {
	checkout?: 'success' | 'cancelled'
	/** Key of the plugin that was for sale. Without it, the checkout was of a plan. */
	plugin?: string
}

/** Where the services send the browser after a checkout. The address proves nothing: only the API says what was paid. */
export function ReturnScreen({ checkout, plugin }: ReturnSearch) {
	return (
		<div className="max-w-3xl">
			<PageHeader title="Pagamento" />
			{checkout === 'success' ? <Waiting plugin={plugin} /> : (
				<>
					<Message title="O pagamento não foi concluído" text="Se quiser, você pode tentar de novo." />
					<Destination plugin={plugin} />
				</>
			)}
		</div>
	)
}

function Waiting({ plugin }: { plugin?: string }) {
	const { isConfirmed, hasAnswer, error, retry } = useConfirmation(plugin)
	const [isLate, setLate] = useState(false)
	useEffect(() => {
		const timer = setTimeout(() => setLate(true), LATE_MS)
		return () => clearTimeout(timer)
	}, [])
	if (error && !hasAnswer) return <ErrorState error={error} onRetry={retry} />
	return (
		<>
			{error && !isConfirmed && <StaleNotice onRetry={retry} />}
			<div role="status"><Message {...describe(isConfirmed, isLate, plugin)} /></div>
			{(isConfirmed || isLate) && <Destination plugin={plugin} />}
		</>
	)
}

function describe(isConfirmed: boolean, isLate: boolean, plugin?: string) {
	if (isConfirmed) {
		return plugin === undefined
			? { title: 'Assinatura confirmada', text: 'O novo plano já vale para a sua conta.' }
			: { title: 'Compra confirmada', text: `O plugin ${plugin} já pode ser instalado nos seus bots.` }
	}
	if (isLate) {
		return {
			title: 'A confirmação ainda não chegou',
			text: `Você pode sair desta página. O resultado vai aparecer ${plugin === undefined ? 'em Conta' : 'na página do plugin e em Conta'} quando o serviço de pagamento responder.`,
		}
	}
	return { title: 'Esperando a confirmação', text: 'O serviço de pagamento ainda não respondeu. Esta página se atualiza sozinha.' }
}

function Message({ title, text }: { title: string, text: string }) {
	return (
		<div className="rounded-xl border bg-card p-5">
			<h2 className="font-semibold">{title}</h2>
			<p className="mt-1 text-sm wrap-anywhere text-muted-foreground">{text}</p>
		</div>
	)
}

function Destination({ plugin }: { plugin?: string }) {
	const className = `mt-4 ${buttonClass({ variant: 'secondary' })}`
	if (plugin === undefined) return <Link to="/account" className={className}>Ir para a conta</Link>
	return <Link to="/store/$key" params={{ key: plugin }} className={className}>Ir para o plugin</Link>
}
