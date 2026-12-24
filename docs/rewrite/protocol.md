# packages/protocol

Contratos em Zod entre processos. Sem Socket.IO, sem tRPC e sem lógica de negócio.

## O que está errado hoje

- O protocolo do daemon está escrito à mão dos dois lados e já divergiu (`server/src/services/NodeBridge.ts:78`, `daemon/src/models.rs:32`). O campo é opcional, então ninguém acusa erro.
- Um segundo protocolo de node, morto, continua no código (`packages/socket/src/contract/node.ts:7`).
- Os eventos de todos os públicos são unidos em um só tipo (`packages/socket/src/contract/index.ts:68`). Por isso compila enviar um evento ao namespace errado, e o painel nunca recebe status, console ou estatísticas.
- O manifesto e as variáveis do plugin estão descritos em pelo menos três lugares (`packages/build/src/types/index.ts:42`, `packages/discord/src/types/plugin.ts:126`, `packages/plugin/src/env.ts:19`).

## Desenho

```
packages/protocol/
  src/common.ts     erro {code, message}, limites, versão do protocolo
  src/daemon.ts     API ↔ daemon
  src/bot.ts        API ↔ bot
  src/manifest.ts   manifesto do plugin, variáveis, faixa de versão do SDK
  schema/           JSON Schema gerado, usado pelo Rust e versionado no git
  fixtures/         mensagens de exemplo lidas pelos testes dos dois lados
```

Entradas separadas (`@fragment/protocol/daemon`, `/bot`, `/manifest`). Nunca há um tipo que junte públicos.

**Envelope** (JSON sobre WebSocket com TLS, na porta HTTP da API):

| Tipo | Campos |
|---|---|
| `request` | `id`, `method`, `params` |
| `response` | `id`, `result` ou `error {code, message}` |
| `event` | `name`, `data` |

Cada método declara `params` e `result` juntos. Campos desconhecidos são **recusados**, o que teria mostrado o erro de `envs` na primeira execução. Limite de 1 MB por mensagem e 10 s para autenticar.

### API ↔ daemon

| Direção | Mensagem | Conteúdo |
|---|---|---|
| daemon → API | `hello` | versão do protocolo, versão do daemon, credencial, recursos da máquina |
| API → daemon | resposta do `hello` | lista completa das instâncias desejadas, chaves públicas de assinatura |
| API → daemon | `instance.apply` | `InstanceSpec` |
| API → daemon | `instance.ready` | `botId`, `generation`: o bot confirmou o início |
| API → daemon | `instance.remove` | `botId`, `deleteData` |
| API → daemon | `plugin.inspect` | imagem do bot, por digest, e URL e `sha256` do arquivo; devolve o manifesto. Um node sem bots também inspeciona |
| daemon → API | `instance.status` | `botId`, `generation`, `state`, motivo da falha |
| daemon → API | `instance.stats` | CPU e memória, a cada 5 s |
| daemon → API | `instance.log` | linhas do console, em lotes |

```ts
InstanceSpec = {
	botId, generation, state: 'running' | 'stopped',
	image,                       // referência com digest
	memoryMb, cpu,
	credential,                  // só do bot
	plugins: [{ key, version, sha256, signature, url }],
}
```

`generation` aumenta a cada mudança. Na reconexão, o daemon só mexe no que tem geração diferente.

### API ↔ bot

| Direção | Mensagem | Conteúdo |
|---|---|---|
| bot → API | `hello` | versão do protocolo, versão do bot, credencial |
| API → bot | resposta do `hello` | token do Discord, idioma, variáveis por plugin |
| API → bot | `settings.changed` | variáveis e idioma, aplicados sem reiniciar |
| bot → API | `ready` | versões carregadas e falhas por plugin |
| bot → API | `activity` | registro para a tela de atividade |

O bot é identificado **pela credencial**, nunca por um número que ele informa. Hoje qualquer cliente conectado escolhe o bot (`server/src/socket/events/node/clientIdentify.ts:14`).

## Passos

| # | Passo | Prova |
|---|---|---|
| 1 | `common`, `daemon`, `bot` e `manifest` em Zod | checagem de tipos passa |
| 2 | Gerar `schema/` e exemplos; a CI gera de novo e compara | alterar um campo sem gerar de novo faz a CI falhar |
| 3 | Tipos do Rust gerados a partir de `schema/` | `cargo test` lê todos os exemplos |

**Testes:** só a leitura dos exemplos JSON nos dois lados. Falha se um lado mudar um campo; nada mais avisaria, porque TypeScript e Rust compilam separados.
**Migração de dados:** nenhuma.
