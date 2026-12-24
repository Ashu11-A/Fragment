import { clsx } from 'clsx'
import { memo, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../../shared/ui/Button'
import { EmptyState } from '../../shared/ui/EmptyState'
import { ErrorState } from '../../shared/ui/ErrorState'
import { Skeleton } from '../../shared/ui/Skeleton'
import { StaleNotice } from '../../shared/ui/StaleNotice'
import { useBotConsole, type ConsoleLine } from './useBotFeed'

const time = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'medium' })

export function ConsoleScreen({ botId }: { botId: number }) {
	const { data: lines, isOpen, error, retry } = useBotConsole(botId)
	if (!lines) {
		if (error) return <ErrorState error={error} onRetry={retry} />
		if (!isOpen) return <Skeleton />
		return <EmptyState title="Nenhuma linha ainda" description="O que o bot escrever aparece aqui na hora." />
	}
	return (
		<>
			{Boolean(error) && <StaleNotice onRetry={retry} />}
			<Lines lines={lines} />
		</>
	)
}

/** Follows the newest line until the person scrolls up. */
function Lines({ lines }: { lines: ConsoleLine[] }) {
	const box = useRef<HTMLDivElement>(null)
	const [isFollowing, setFollowing] = useState(true)
	useLayoutEffect(() => {
		if (isFollowing) box.current!.scrollTop = box.current!.scrollHeight
	}, [lines, isFollowing])
	return (
		<>
			<div
				ref={box}
				role="region"
				aria-label="Linhas do console"
				tabIndex={0}
				className="h-120 overflow-y-auto rounded-xl border bg-input p-3 font-mono text-xs leading-relaxed"
				onScroll={({ currentTarget: { scrollTop, clientHeight, scrollHeight } }) => setFollowing(scrollHeight - scrollTop - clientHeight < 16)}
			>
				{lines.map(line => <Line key={line.number} line={line} />)}
			</div>
			<div className="mt-3 flex min-h-8 flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
				<p>As linhas de erro aparecem em vermelho.</p>
				{!isFollowing && <Button variant="secondary" size="sm" onClick={() => setFollowing(true)}>Ir para a última linha</Button>}
			</div>
		</>
	)
}

/** A new line does not draw the other thousands again. */
const Line = memo(function Line({ line: { at, stream, text } }: { line: ConsoleLine }) {
	return (
		<div className="flex gap-3">
			<time dateTime={at} className="shrink-0 text-muted-foreground tabular-nums">{time.format(new Date(at))}</time>
			<span className={clsx('min-w-0 whitespace-pre-wrap wrap-anywhere', stream === 'stderr' && 'text-destructive-text')}>{text}</span>
		</div>
	)
})
