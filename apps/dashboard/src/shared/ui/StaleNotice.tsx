import { useEffect, useState } from 'react'
import { Button } from './Button'
import { Notice } from './Notice'

/** The API ends each subscription every 5 minutes, and the browser takes about 3 seconds to come back. */
const TOLERANCE_MS = 5_000

/** Above data that stopped updating. Waits before it appears, because most interruptions end by themselves. */
export function StaleNotice({ onRetry }: { onRetry: () => void }) {
	const [isLate, setLate] = useState(false)
	useEffect(() => {
		const timer = setTimeout(() => setLate(true), TOLERANCE_MS)
		return () => clearTimeout(timer)
	}, [])
	if (!isLate) return null
	return (
		<Notice tone="warning" className="mb-4">
			<p>Sem conexão com o servidor. O que aparece aqui pode estar desatualizado.</p>
			<Button variant="secondary" size="sm" className="mt-2" onClick={onRetry}>Tentar de novo</Button>
		</Notice>
	)
}
