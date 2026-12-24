import { useState } from 'react'
import { errorMessage } from '../../shared/api'
import { MemoryField } from '../../shared/MemoryField'
import { Button } from '../../shared/ui/Button'
import { Confirmation } from '../../shared/ui/Confirmation'
import { inputClass } from '../../shared/ui/Field'
import { Notice } from '../../shared/ui/Notice'
import { languages } from './languages'
import { useBot, useBotLanguage, useBotMemory } from './useBot'
import { useBotDeletion } from './useBotList'
import { VariableSection } from './VariableSection'

export function SettingsScreen({ botId }: { botId: number }) {
	return (
		<div className="max-w-3xl space-y-10">
			<LanguageSection botId={botId} />
			<MemorySection botId={botId} />
			<VariableSection botId={botId} />
			<DeletionSection botId={botId} />
		</div>
	)
}

function LanguageSection({ botId }: { botId: number }) {
	const { language } = useBot(botId)
	const { mutate, isPending, isSuccess, error } = useBotLanguage(botId)
	return (
		<section>
			<h2 className="font-semibold"><label htmlFor="language">Idioma</label></h2>
			<p id="language-hint" className="mt-1 text-sm text-muted-foreground">O idioma em que o bot responde no Discord.</p>
			<form
				className="mt-4 flex flex-wrap gap-2"
				onSubmit={event => {
					event.preventDefault()
					mutate({ id: botId, language: String(new FormData(event.currentTarget).get('language')) })
				}}
			>
				<div className="w-full sm:w-72">
					<select id="language" name="language" defaultValue={language} aria-describedby="language-hint" className={inputClass}>
						{languages.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
					</select>
				</div>
				<Button type="submit" disabled={isPending}>Salvar idioma</Button>
			</form>
			{isSuccess && <Notice tone="success" className="mt-4">Idioma salvo.</Notice>}
			{error && <Notice tone="error" className="mt-4">{errorMessage(error)}</Notice>}
		</section>
	)
}

function MemorySection({ botId }: { botId: number }) {
	const { enabled, memoryMb, memory } = useBot(botId)
	const { mutate, isPending, isSuccess, error } = useBotMemory(botId)
	if (!memory) return null
	return (
		<section>
			<h2 className="font-semibold">Recursos</h2>
			<p className="mt-1 text-sm text-muted-foreground">
				Quanto o bot pode usar no servidor.
				{enabled && ' Ele está ligado e reinicia quando você salva a memória.'}
			</p>
			<form
				className="mt-4 space-y-4"
				onSubmit={event => {
					event.preventDefault()
					mutate({ id: botId, memoryMb: Number(new FormData(event.currentTarget).get('memoryMb')) })
				}}
			>
				<div className="sm:w-72">
					<MemoryField memory={memory} defaultValue={memoryMb} />
				</div>
				<Button type="submit" disabled={isPending}>Salvar memória</Button>
			</form>
			{isSuccess && <Notice tone="success" className="mt-4">Memória salva.</Notice>}
			{error && <Notice tone="error" className="mt-4">{errorMessage(error)}</Notice>}
		</section>
	)
}

function DeletionSection({ botId }: { botId: number }) {
	const { name } = useBot(botId)
	const { mutate, isPending, error, reset } = useBotDeletion()
	const [isAsking, setAsking] = useState(false)
	return (
		<section>
			<h2 className="font-semibold">Excluir bot</h2>
			<p className="mt-1 text-sm text-muted-foreground">Desliga o bot e apaga os dados dele no Fragment. A aplicação no Discord continua existindo.</p>
			<Button
				variant="destructive"
				className="mt-4"
				onClick={() => {
					reset()
					setAsking(true)
				}}
			>
				Excluir bot
			</Button>
			{isAsking && (
				<Confirmation
					title={`Excluir o bot ${name}?`}
					action="Excluir"
					isPending={isPending}
					error={error}
					onConfirm={() => mutate({ id: botId })}
					onClose={() => setAsking(false)}
				>
					<p>O bot sai do ar, e as configurações, as variáveis e os dados dele são apagados. Não há como desfazer.</p>
				</Confirmation>
			)}
		</section>
	)
}
