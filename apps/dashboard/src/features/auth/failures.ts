/** Text of each code that the API puts in the address when a login or a link fails (`LoginFailure`). */
const texts = new Map([
	['expired', 'O login demorou demais ou começou em outro navegador. Tente de novo.'],
	['cancelled', 'O login foi cancelado antes do fim.'],
	['unavailable', 'O serviço de login não respondeu como esperado. Tente de novo em alguns minutos.'],
	['email-discord', 'Este e-mail já tem uma conta que entra pelo Discord. Entre com o Discord e vincule o outro login na tela da conta.'],
	['email-google', 'Este e-mail já tem uma conta que entra pelo Google. Entre com o Google e vincule o outro login na tela da conta.'],
	['session', 'Entre na sua conta antes de vincular outro login.'],
	['taken', 'Este login já pertence a outra conta.'],
	['linked', 'Sua conta já tem um login deste serviço. Desvincule-o antes de vincular outro.'],
])

/** The code comes from the address, which anyone can write: it never appears on the screen. */
export const failureText = (code: string) => texts.get(code) ?? 'Não foi possível concluir o login. Tente de novo.'

/** Address of the screens that show the reason, `?error=<code>`. */
export const failureSearch = ({ error }: Record<string, unknown>): { error?: string } => error === undefined ? {} : { error: String(error) }
