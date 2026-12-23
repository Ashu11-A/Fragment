# Plano de reescrita do Fragment

Base: commit `9e895f4` da branch `workspace`, lido por 10 agentes em 2026-12-23. O projeto **não foi executado**: "quebrado" significa que o código se contradiz, salvo quando o texto diz "testado". Nenhum código muda antes da aprovação deste plano.

## Por que reescrever

O desenho geral é bom: um container por bot, conexão sempre de dentro para fora e plugins declarativos. O que falha são as ligações entre as partes.

| Problema | Evidência |
|---|---|
| Nenhum plugin carrega: exigem core `^1.2.3`, e o carregador informa `1.0.0` | `packages/worker/src/controllers/Manager.ts:16`, `core/package.json:3` |
| O bot não entra no Discord: o token chega em `DISCORD_TOKEN`, que o core não lê | `core/src/controller/discord.ts:24` |
| Os dados dos plugins ficam fora do volume e somem quando o container é recriado | `packages/utils/src/app.ts:18`, `packages/database/src/database.ts:23` |
| Variáveis se perdem: o servidor envia `envs`, o daemon espera `envVars` | `server/src/services/NodeBridge.ts:78`, `daemon/src/models.rs:32` |
| Instalar plugin responde 401, porque o link vai sem token | `server/routes/bots/plugins/install.ts:50`, `server/routes/fastify/nodeConfig.ts:65` |
| O token do node vaza para usuários comuns e dá acesso aos bots de outros clientes | `server/routes/bots/list.ts:23`, `server/routes/fastify/nodeConfig.ts:109` |
| O plano pago é ativado sem cobrança | `server/routes/subscriptions/upgrade.ts:43` |
| As rotas de releases nunca entraram no git | `server/routes/index.ts:11`, `.gitignore:2` |

A causa comum é a **fragmentação**: o mesmo contrato está escrito à mão em vários lugares, sem nada que acuse a diferença. São 11 pacotes, e a maioria tem um único consumidor.

## Estrutura nova

```
apps/
  api/          Fastify + tRPC + MariaDB. Único processo que conhece contas, dinheiro e arquivos
  dashboard/    React + Vite. Painel do cliente, da loja e do administrador
  bot/          Processo do bot: conecta ao Discord e hospeda os plugins
  daemon/       Rust. Um por node: mantém os containers no estado que a API pede
packages/
  protocol/     Contratos em Zod entre api, bot, daemon, sdk e cli
  plugin-sdk/   Única dependência de quem escreve plugins
  cli/          fragment build | dev | publish | migrate
plugins/
  base/         Modelo mínimo de plugin
  tickets/      Plugin oficial de tickets
```

De 11 pacotes para 3. Um pacote só existe quando **dois ou mais** consumidores o usam.

| Hoje | Destino |
|---|---|
| `server` | `apps/api` |
| `core`, `packages/worker`, `packages/database`, parte interna de `packages/discord` | `apps/bot` |
| `packages/plugin`, parte pública de `packages/discord`, `packages/lang` | `packages/plugin-sdk` |
| `packages/socket` e os formatos do daemon | `packages/protocol` |
| `packages/build` | `packages/cli`, sem a interface de terminal e sem binários |
| `packages/storage`, `packages/discord-oauth` | `apps/api/src/services` |
| `packages/env` | um `src/config.ts` com Zod em cada app |
| `packages/utils`, `@ashu11a/constatic` | removidos |

Regras de dependência, verificadas no lint:
1. Um app nunca importa outro. Única exceção: o dashboard importa **só o tipo** do roteador tRPC da API.
2. Plugins importam apenas `@fragment/plugin-sdk`, `discord.js` e `typeorm`.
3. `process.env` só é lido em `src/config.ts`.

## Como as partes conversam

```
navegador ──tRPC (HTTP + SSE)──▶ api ◀──WebSocket── daemon ──Docker──▶ container do bot
                                  ▲                                        │
                                  └───────────────WebSocket────────────────┘
```

- **Estado desejado:** a API envia ao daemon como cada bot deve estar, e o daemon ajusta o Docker. Criar, atualizar, instalar plugin e reiniciar usam a mesma operação.
- **Uma credencial por ator:** usuário (cookie), node, bot e CI. O node nunca recebe o token do Discord nem uma sessão de usuário.
- **Um só lugar para cada formato:** `packages/protocol`. Os tipos do Rust são gerados dele.

## Decisões suas (2026-12-23)

| Tema | Decisão |
|---|---|
| Produção | Não está no ar: banco novo, sem migração de dados |
| Plugins | Mesmo código-fonte, recompilado. Imports ajustados por script |
| Nodes | Só da plataforma, escolhidos automaticamente |
| Daemon | Rust, com tipos gerados |
| Login | Discord e Google, com vínculo dos dois na mesma conta. Sem senha |
| Cobrança | Já na primeira versão, sempre em reais |
| Repasse aos criadores | Manual no início; automático quando o Mercado Pago for integrado |
| Loja | Terceiros publicam, com aprovação e assinatura |
| Self-hosted | Não. O bot é uma imagem de container |
| Constatic | Substituída por um roteador próprio |

## Perguntas abertas

1. **Preços em reais** do Pro e do Enterprise. Hoje são US$ 9,99 e US$ 29,99. Sem padrão: os valores são seus, e são necessários até a etapa 5.
2. **Usar o Mercado Pago desde a primeira versão, sem o Stripe?** *Padrão: Stripe na etapa 5 e Mercado Pago na etapa 7*. **Recomendo ir direto ao Mercado Pago**, com repasse manual na etapa 5 e automático na 7: é uma integração em vez de duas, e nenhum assinante precisa cadastrar o cartão de novo na troca. O código atual do Stripe será reescrito de qualquer forma.

## Padrões que adotei

- Licença aceita uma vez por conta, no dashboard. Hoje ela bloqueia a inicialização do bot sem ter tela (`core/src/controller/license.ts:57`).
- Um plugin comprado vale para sempre, em todos os bots da conta.
- Plano cancelado vale até o fim do período pago. Depois, os bots acima do limite gratuito são parados, sem apagar dados.
- Atualização de plugin é manual, com aviso no dashboard. A do bot é liberada pelo administrador, em lotes.
- Cada instalação guarda a versão exata do plugin. Hoje o daemon baixa sempre a mais recente (`server/routes/fastify/nodeConfig.ts:75`).
- Só MariaDB, um processo da API e sem Redis, usado hoje apenas na trava dos crons (`server/src/infra/cron.ts:9`).
- Imagem do bot no GitHub Container Registry.

**Fora da primeira versão:** mover bots entre nodes, backup automático dos volumes, tema claro, várias instâncias da API, plugins com telas próprias e a aba "Database", que hoje mostra dados inventados (`dashboard/src/lib/database-table.ts:18`).

## Ordem de execução

Cada etapa só termina com a prova da última coluna. As telas entram junto com a função que mostram.

| Etapa | Entrega | Depende de | Prova |
|---|---|---|---|
| 0. Base | Branch `rewrite`, código antigo removido (continua no git), workspaces, lint, tsconfig, CI; provas técnicas abaixo | — | CI verde em um clone limpo |
| 1. Plugins | `protocol`, `plugin-sdk`, host em `apps/bot`, `cli build`, `plugins/base` | 0 | O arquivo compilado de `base` carrega no bot e responde a um comando em um servidor de teste |
| 2. Bot na nuvem | `apps/daemon`, API com login por Discord e Google, nodes e bots, telas correspondentes | 1 | Entrar pelos dois serviços na mesma conta; criar um bot no painel, vê-lo online, reiniciar o node e o bot voltar sozinho |
| 3. Distribuição | Envio, inspeção, aprovação, assinatura, instalação, atualização e telas da loja | 2 | Publicar `base`, aprovar, instalar pelo painel e atualizar de versão |
| 4. Tickets | `plugins/tickets` | 1 (código), 3 (instalação) | **Teste de aceitação principal**, abaixo |
| 5. Cobrança | Planos e plugins pagos em reais pelo Stripe, repasse manual, com telas | 3 | Assinar, cancelar, comprar e registrar um repasse no modo de teste |
| 6. Lançamento | Release automático, instalação do daemon, README e CLAUDE.md novos | 4, 5 | Uma tag gera imagem e daemon, e um node novo sobe só com a documentação |
| 7. Mercado Pago | Pagamento pelo Mercado Pago, com repasse automático | 6 | Uma venda de teste divide o valor entre criador e plataforma sem ação manual |

As etapas 4 e 5 podem andar em paralelo. A etapa 7 vem depois do lançamento.

**Teste de aceitação principal:** um bot em container, com o plugin de tickets instalado pelo painel, conecta ao Discord, abre um ticket e **mantém o ticket depois de o container ser recriado**.

### Provas técnicas da etapa 0

| Dúvida | Situação |
|---|---|
| TypeORM sobre `bun:sqlite`, no lugar do sql.js | **Testado em 2026-12-23** com TypeORM 0.3.28 e Bun 1.4.0: migrations, transação, JSON, relações e cascata funcionaram por um adaptador passado na opção `driver` |
| Bot e plugin usarem a mesma cópia de `discord.js` e `typeorm` no container | **Testado em 2026-12-23** com dependências em `/node_modules` da imagem: `instanceof Message` verdadeiro no plugin e tabelas do TypeORM compartilhadas, em container somente leitura e sem root |
| Assinaturas tRPC por SSE com Fastify no Bun | **Testado em 2026-12-23** com tRPC 11.37 e Fastify 5.12: 10 minutos em uma só conexão, 30 eventos sem perda; ao reiniciar o servidor, o cliente voltou de onde parou |
| Tipos Rust gerados do JSON Schema | **Testado em 2026-12-23** com `typify` 0.11 e o contrato real do daemon, com uniões. Limites numéricos não passam para o Rust: o daemon confere `cpu` e `publicKeys` ao receber (etapa 2) |

## Pontos críticos e testes

Hoje não há testes em TypeScript. Seguindo sua regra, só entram testes para falhas silenciosas ou sem volta.

| # | Ponto crítico | Onde |
|---|---|---|
| 1 | Uma pessoa lê ou controla o bot ou a conta de outra | [api](api.md) |
| 2 | Dinheiro: liberar sem pagamento confirmado, processar o mesmo aviso ou repassar a mesma venda duas vezes | [api](api.md) |
| 3 | Atualizar um plugin apaga os dados do cliente | [bot](bot.md) |
| 4 | Mudam os nomes de tabelas ou IDs de botões, e as mensagens já enviadas param de responder | [plugin-sdk](sdk.md) |
| 5 | O daemon executa um plugin adulterado | [daemon](daemon.md) |
| 6 | Um ticket é apagado antes de o histórico ser enviado | [plugins](plugins.md) |

## Um plano por módulo

[protocol](protocol.md) · [plugin-sdk](sdk.md) · [bot](bot.md) · [daemon](daemon.md) · [api](api.md) · [dashboard](dashboard.md) · [cli e CI](cli.md) · [plugins](plugins.md)
