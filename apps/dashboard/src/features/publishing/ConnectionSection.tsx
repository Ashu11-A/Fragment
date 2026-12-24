import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Badge } from '../../shared/ui/Badge'
import { Button, buttonClass } from '../../shared/ui/Button'
import { Confirmation } from '../../shared/ui/Confirmation'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Notice } from '../../shared/ui/Notice'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { usePaymentServices } from '../billing/useBilling'
import { useConnection, useDisconnection } from './usePublishing'

const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' })

/** Text of each code that the API puts in the address when the connection fails. */
const failures = new Map([
	['expired', 'A conexão com o Mercado Pago demorou demais ou começou em outro navegador. Tente de novo.'],
	['cancelled', 'A conexão com o Mercado Pago foi cancelada antes do fim.'],
	['unavailable', 'O Mercado Pago não respondeu como esperado. Tente conectar de novo em alguns minutos.'],
])

/** The code comes from the address, which anyone can write: it never appears on the screen. */
export function ConnectionFailure({ code }: { code: string }) {
	return <Notice tone="error">{failures.get(code) ?? 'Não foi possível conectar o Mercado Pago. Tente de novo.'}</Notice>
}

export function ConnectionSection() {
	const { data: services, error, refetch } = usePaymentServices()
	const heading = useRef<HTMLHeadingElement>(null)
	if (services && !services.includes('mercadopago')) return null
	return (
		<section>
			<h2 ref={heading} tabIndex={-1} className="mb-4 font-semibold">Mercado Pago</h2>
			{services && <Connection onDisconnect={() => heading.current!.focus()} />}
			{!services && (error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton rows={1} />)}
		</section>
	)
}

/** `onDisconnect` runs after the dialog closes. The button that opened it is gone by then, so the focus needs another place. */
function Connection({ onDisconnect }: { onDisconnect: () => void }) {
	const { data: connection, error, refetch } = useConnection()
	const [isDisconnecting, setDisconnecting] = useState(false)
	if (connection === undefined) return error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Skeleton rows={1} />
	return (
		<>
			{error && <StaleNotice onRetry={() => void refetch()} />}
			<div className="rounded-xl border bg-card p-4 text-sm">
				{!connection && (
					<>
						<Badge label="Não conectado" dot="bg-muted-foreground" />
						<p className="mt-2 text-muted-foreground">Conecte sua conta para vender seus plugins também pelo Mercado Pago. A sua parte de cada venda vai direto para ela.</p>
						<ConnectLink label="Conectar Mercado Pago" />
					</>
				)}
				{connection?.lost && (
					<>
						<Badge label="Conexão perdida" dot="bg-destructive-text" />
						<p className="mt-2 text-muted-foreground">O Mercado Pago não renovou a autorização. Conecte a conta de novo para voltar a vender por ele.</p>
						<ConnectLink label="Conectar de novo" />
					</>
				)}
				{connection && !connection.lost && (
					<>
						<Badge label="Conectado" dot="bg-success" />
						<p className="mt-2 text-muted-foreground">
							Desde <time dateTime={connection.connectedAt}>{date.format(new Date(connection.connectedAt))}</time>. A sua parte de cada venda pelo Mercado Pago vai direto para a sua conta.
						</p>
						<Button variant="secondary" className="mt-4" onClick={() => setDisconnecting(true)}>Desconectar</Button>
					</>
				)}
			</div>
			{isDisconnecting && (
				<DisconnectionDialog
					onClose={() => setDisconnecting(false)}
					onSuccess={() => {
						flushSync(() => setDisconnecting(false))
						onDisconnect()
					}}
				/>
			)}
		</>
	)
}

/** A page of the API, outside the router of the dashboard. */
function ConnectLink({ label }: { label: string }) {
	return <a href="/auth/mercadopago/connect" className={`mt-4 ${buttonClass()}`}>{label}</a>
}

function DisconnectionDialog({ onClose, onSuccess }: { onClose: () => void, onSuccess: () => void }) {
	const { mutate, isPending, error } = useDisconnection()
	return (
		<Confirmation
			title="Desconectar o Mercado Pago?"
			action="Desconectar"
			isPending={isPending}
			error={error}
			onConfirm={() => mutate(undefined, { onSuccess })}
			onClose={onClose}
		>
			<p>Seus plugins deixam de ser vendidos pelo Mercado Pago. Um pagamento que já estava aberto ainda pode ser concluído, e o valor vai para a conta desconectada.</p>
			<p>As vendas pelo Stripe continuam no repasse manual.</p>
		</Confirmation>
	)
}
