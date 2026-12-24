import { useState } from 'react'
import { errorMessage } from '../../shared/api'
import { Button } from '../../shared/ui/Button'
import { Dialog } from '../../shared/ui/Dialog'
import { Field } from '../../shared/ui/Field'
import { Notice } from '../../shared/ui/Notice'
import { usePriceChange } from './usePublishing'

const reais = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2 })

interface PriceFormProps {
	/** Key of the plugin. */
	plugin: string
	/** The current one, in cents. */
	price: number
	onClose: () => void
}

export function PriceForm({ plugin, price, onClose }: PriceFormProps) {
	const { mutate, isPending, error } = usePriceChange()
	const [text, setText] = useState(() => reais.format(price / 100))
	return (
		<Dialog title={`Preço de ${plugin}`} onClose={onClose}>
			<form
				className="space-y-4"
				onSubmit={event => {
					event.preventDefault()
					mutate({ key: plugin, price: toCents(text) }, { onSuccess: onClose })
				}}
			>
				<p className="text-sm text-muted-foreground">O novo preço vale para as próximas compras. Quem já comprou continua com o plugin.</p>
				<Field
					label="Preço em reais"
					hint="Por exemplo, 19,90. Com 0, o plugin é gratuito."
					inputMode="decimal"
					pattern="(\d+|\d{1,3}(\.\d{3})+)([.,]\d{1,2})?"
					title="Um valor em reais, como 19,90"
					required
					value={text}
					onChange={event => setText(event.currentTarget.value)}
				/>
				{error && <Notice tone="error">{errorMessage(error)}</Notice>}
				<div className="flex flex-wrap justify-end gap-2 pt-2">
					<Button variant="secondary" onClick={onClose}>Cancelar</Button>
					<Button type="submit" disabled={isPending}>Salvar preço</Button>
				</div>
			</form>
		</Dialog>
	)
}

/** Joins the digits instead of multiplying, because 19.9 * 100 is not exact. A dot before 3 digits separates the thousands. */
function toCents(text: string) {
	const [, whole, cents = ''] = /^(.+?)(?:[.,](\d{1,2}))?$/.exec(text)!
	return Number(whole!.replaceAll('.', '') + cents.padEnd(2, '0'))
}
