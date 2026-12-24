import license from '@root/LICENSE.pt-BR.md?raw'
import { marked } from 'marked'
import { errorMessage } from '../../shared/api'
import { Button } from '../../shared/ui/Button'
import { Notice } from '../../shared/ui/Notice'
import { PageHeader } from '../../shared/ui/PageHeader'
import { useAccount, useLicenseAcceptance } from './useAccount'

const html = marked.parse(license, { async: false })

export function LicenseScreen() {
	const { license: { current } } = useAccount()
	const { mutate, isPending, error } = useLicenseAcceptance()
	return (
		<main className="mx-auto max-w-2xl px-4 py-8 md:py-12">
			<PageHeader title="Licença de uso" />
			<p className="text-sm text-muted-foreground">Versão {current}. Para usar o Fragment, leia e aceite o texto abaixo.</p>
			<div className="my-6 prose rounded-xl border bg-card p-5 text-sm leading-relaxed" dangerouslySetInnerHTML={{ __html: html }} />
			{error && <Notice tone="error" className="mb-4">{errorMessage(error)}</Notice>}
			<Button disabled={isPending} onClick={() => mutate()}>Aceitar a licença</Button>
		</main>
	)
}
