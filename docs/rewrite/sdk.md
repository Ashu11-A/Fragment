# packages/plugin-sdk

A única dependência de quem escreve plugins. Define comandos, botões, eventos, crons, tabelas e variáveis. Não abre conexões e não registra nada sozinho.

## O que está errado hoje

- O autor depende de quatro pacotes (`build`, `database`, `discord`, `plugin`) e de um arquivo do core (`plugins/base/src/app.ts:4`), então o plugin só compila dentro deste repositório.
- Criar um objeto já o registra em um singleton global (`packages/discord/src/registries/slashCommands.ts:18`). Por isso, descarregar um plugin deixa botões e eventos ativos (`packages/worker/src/controllers/Plugin.ts:255`).
- A identidade do plugin vem de uma variável global (`packages/discord/src/utils/pluginComponentPath.ts:19`).
- `Modal` só atende um dos dois tipos de formulário (`packages/discord/src/registries/components.ts:105`). Os 9 formulários do tickets não devem responder.
- `YouSure` não responde ao clique em "Confirmar", e `DiscordError` ignora mensagens e interações já respondidas (`packages/discord/src/utils/fragmentError.ts:61`).

## API recomendada

```ts
export default definePlugin({
	sdk: '^2.0.0',
	dependencies: { base: '^1.0.0' },
	envs: [{ name: 'API_KEY', type: 'secret', required: true }],
	intents: ['Guilds', 'GuildMessages'],
	entities: { guilds: Guild, tickets: Ticket },
	migrations: [Init1700000000000],
	setup(ctx) {
		ctx.command(ticket)
		ctx.component(claim)
		ctx.event(messageDelete)
		ctx.cron(cleanup)
		ctx.onUnload(() => {})
	},
})
```

`ctx` também oferece `client`, `env`, `logger`, `t()` para textos, `use('outro-plugin')` para as tabelas de uma dependência e `onGuild()`, chamado para cada servidor existente e para cada novo.

Regras:
1. Definições são dados. Só `ctx.*` registra, e o host sabe desfazer cada registro.
2. O prefixo dos IDs vem do plugin em execução, nunca de uma variável global.
3. Componentes e subcomandos aceitam `permissions`, verificada antes do código do plugin.
4. Um `UserError` lançado pelo plugin vira resposta ao usuário. Qualquer outro erro vai para o log com o nome do plugin.

## Compatibilidade

Promessa: **o código-fonte atual funciona depois do script de imports e de uma nova compilação.** Arquivos `.js` antigos são recusados com uma mensagem clara.

| Continua igual | Regra |
|---|---|
| `export default new Plugin({ dependencies, envs, setup })` | camada fina sobre `definePlugin`, marcada como obsoleta |
| `ctx.command`, `event`, `component`, `cron`, `registerEntity`, `registerSchema` | mesma assinatura |
| `Command` com `.action()`, `Event`, `Button`, `Modal`, seletores, `ButtonBuilder`, `ModalBuilder`, `StringSelectMenuBuilder`, `ActionDrawer`, `buttonRedirect`, `YouSure`, `DiscordError`, `checkURL`, `checkHexCor` | mesmos nomes; param de registrar ao serem criados |
| Tabelas `<chave>_<tabela>` | regra atual, `packages/worker/src/controllers/Context.ts:31` |
| IDs `/<chave>/<nome>` | regra atual, `packages/discord/src/utils/pluginComponentPath.ts:15` |
| Variáveis `<CHAVE>_<NOME>` em `process.env` | regra atual, `server/src/services/BotRuntime.ts:116`, com a chave fixa no lugar do nome editável |
| Pastas `src/discord/{commands,components,events,crons}` | continuam sendo registradas pelo build |

A chave é o nome do pacote sem `plugin-` (o do tickets é `ticket`). O script `fragment migrate` troca os imports e converte `dependencies.core` em `sdk`. Plugins com tabelas precisam de uma primeira migration, gerada pela CLI.

Sai sem substituto: a reexportação de `@magicyan/discord`, que nada no repositório usa (`packages/discord/src/app.ts:9`).

## Onde fica cada coisa

```
packages/plugin-sdk/src/
  plugin.ts      definePlugin, chave e prefixos
  context.ts     tipos do ctx
  command.ts  component.ts  event.ts  cron.ts
  builder.ts     botões, formulários e seletores já com prefixo
  dialog.ts      confirm() e UserError
  legacy.ts      Plugin, YouSure, DiscordError (saem na versão 3)
  manifest.ts    inspect(): executa setup sem efeitos e devolve o manifesto
```

Reaproveita: a ideia do `inspect()` (`packages/plugin/src/app.ts:101`), as regras de prefixo e os textos dos avisos.

## Passos

| # | Passo | Prova |
|---|---|---|
| 1 | Definições, prefixos e `definePlugin` | `inspect()` de `base` devolve comandos, eventos e tabelas |
| 2 | Camada `legacy` | `plugins/base` e `plugins/tickets` atuais passam na checagem de tipos após `fragment migrate`, exceto por erros que já existiam, que devem ser listados |
| 3 | `confirm()` e `UserError` | clique em "Confirmar" respondido em um servidor de teste |

**Testes (ponto crítico 4):**
- Falha se alguém mudar a regra de IDs ou de tabelas. Compara a lista de todos os IDs e tabelas do tickets com a do código atual; nada mais avisaria, porque as mensagens antigas só falham quando alguém clica.

**Migração de dados:** nenhuma.
