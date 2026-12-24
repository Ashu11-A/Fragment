# apps/api

Fastify 5 + tRPC 11 + TypeORM + MariaDB. Contas, bots, loja, distribuição, cobrança e nodes.

## O que está errado hoje

**Segurança e dinheiro**
- `bots.list` devolve o token do node (`server/routes/bots/list.ts:23`), que dá acesso ao token do Discord e à conta do dono de qualquer bot daquele node (`server/routes/fastify/nodeConfig.ts:109`).
- `plugins.get` devolve os bots de outros clientes, com as variáveis (`server/routes/plugins/get.ts:24`).
- `subscriptions.upgrade` ativa planos sem cobrar (`server/routes/subscriptions/upgrade.ts:43`).
- `assign` instala plugins pagos de graça (`server/routes/bots/plugins/assign.ts:28`), enquanto quem pagou não consegue instalar (`server/routes/bots/plugins/install.ts:29`).
- O comprador escolhe a moeda para o mesmo número (`server/routes/plugins/createCheckout.ts:14`).
- O container recebe uma sessão completa do dono (`server/src/security/containerSession.ts:33`), que plugins de terceiros conseguem ler.
- O login do Discord vincula contas por e-mail sem conferir se ele foi verificado (`server/routes/auth/discordExchange.ts:45`).

**Funcionamento**
- `bots.get` e `bots.delete` pedem a relação `nodes`, que não existe (`server/routes/bots/get.ts:14`, `server/src/database/entity/Bot.ts:46`).
- Excluir um bot não para o container (`server/routes/bots/delete.ts:11`).
- `synchronize: true` em todos os ambientes, sem migrations (`server/src/database/dataSource.ts:71`).
- O modo cluster não combina com conexões guardadas na memória de um processo (`server/src/cluster.ts:9`).
- Os logs do Fastify estão desligados (`server/src/infra/fastify.ts:38`).

## Desenho

Segue suas preferências de API: rotas fora de `src/`, uma por arquivo, `src/config.ts`, schemas em `src/schemas/` e entidades com Active Record. Fastify e tRPC continuam, porque o dashboard depende dos tipos do tRPC. AsterFlow não entra neste plano.

```
apps/api/
  routes/<domínio>/<ação>.ts     auth, bots, plugins, submissions, nodes, billing, admin
  index.ts                       início e encerramento
  src/config.ts                  Zod; recusa segredos de exemplo
  src/schemas/                   entradas e saídas
  src/services/                  regras de negócio
  src/gateway/                   WebSocket de daemons e bots
  src/database/                  datasource.ts, entity/, migration/
  src/jobs/                      vencimento de planos, limpeza
```

| Serviço | Responsabilidade |
|---|---|
| `Accounts` | login por Discord e Google, vínculos, cookie, encerrar sessões |
| `Fleet` | escolher o node, montar a `InstanceSpec`, enviar ao daemon, guardar status |
| `Registry` | arquivos por `sha256`, envio, inspeção, aprovação, assinatura |
| `Entitlements` | **única** resposta para "esta conta pode?": limites do plano e plugins comprados |
| `Billing` | checkout, avisos de pagamento e repasses. O código de cada serviço de pagamento fica em um só arquivo |
| `Vault` | cifra tokens do Discord e variáveis secretas |

### Regras que evitam a volta dos problemas

1. Toda rota declara o schema de **saída**. Uma entidade nunca é devolvida diretamente.
2. Toda rota de bot usa `botProcedure`, que carrega o bot e confere o dono. O administrador passa pela mesma porta, e os limites são sempre os do **dono**.
3. Qualquer mudança em um bot grava no banco, aumenta `generation` e chama `Fleet.apply(botId)`. Não há outro caminho até o daemon.
4. O estado pago só muda por aviso confirmado do serviço de pagamento.

### Credenciais

| Ator | Forma | Alcance |
|---|---|---|
| Usuário | cookie httpOnly com `SameSite=Lax` e token aleatório; o banco guarda só o hash | a própria conta |
| Node | token aleatório, com hash no banco | receber instâncias e baixar plugins dos bots daquele node |
| Bot | calculada por HMAC de `botId` e versão; trocar a versão a revoga | só aquele bot |
| CI e CLI | chave com hash e escopo | `plugins:publish` ou `runtime:publish` |

Os tokens do Discord mantêm AES-256-GCM (`server/src/security/discordTokenCipher.ts:9`), agora com o identificador da chave, para permitir a troca do segredo. As variáveis do tipo `secret` também são cifradas e nunca voltam ao navegador.

### Login e vínculo de contas

- Discord e Google por OAuth, com `state` ligado ao navegador por cookie e PKCE. Sem senha.
- A conta é reconhecida pelo par **serviço + ID do usuário naquele serviço**, nunca pelo e-mail.
- **Vincular** só é possível dentro de uma sessão aberta, em Conta → Logins. A pessoa entra no outro serviço e confirma.
- Se o login novo tiver o e-mail de uma conta existente, o sistema **não** junta as contas. Ele avisa e orienta a entrar pelo serviço original e vincular.
- Um login já usado em outra conta é recusado. Juntar duas contas existentes fica fora da primeira versão.
- Pode-se desvincular um serviço, menos o último.
- O primeiro administrador é definido pelo ID do Discord em `src/config.ts`.

### Dados

| Entidade | Observação |
|---|---|
| `User`, `Session`, `Key` | aceite da licença com versão e data |
| `Identity` | **nova**: serviço (`discord` ou `google`) e ID externo, únicos em conjunto; cada usuário tem um ou dois |
| `Bot` | token cifrado, `generation`, `enabled`, status, `node` |
| `BotPlugin` | **novo**: bot + versão instalada, no lugar da ligação sem versão (`server/src/database/entity/Bot.ts:33`) |
| `Setting` | valor por bot, plugin e nome, com chave única |
| `Node` | hash do token, capacidade, manutenção |
| `Plugin` | `key` única e fixa, criador, preço |
| `PluginRelease` | versão única por plugin, manifesto inspecionado, `sha256`, assinatura, situação |
| `Runtime` | versão da imagem do bot: digest, versão do SDK, promovida ou não |
| `File` | `sha256` único |
| `Plan`, `Subscription`, `Purchase` | valores em centavos de real; serviço de pagamento e ID externo |
| `PaymentEvent` | serviço e ID do aviso, únicos em conjunto |
| `Payout` | repasse a um criador: valor, data, administrador e as vendas incluídas |
| `Activity` | apagada após 30 dias |

Excluir uma conta para os bots e apaga os dados pessoais, mas mantém as vendas, sem identificação.

### Regras de negócio preservadas

- Planos de hoje: Free (1 bot, 3 plugins, 512 MB, 1 CPU), Pro (5 bots, 2 GB, 2 CPU) e Enterprise (sem limite, 8 GB por bot, 4 CPU), de `server/routes/plans/list.ts:5`. Na reescrita: Pro R$ 29,90 e Enterprise R$ 89,90 por mês, e o Enterprise passa a ter **teto de 20 bots e 16 GB somados nos bots ligados**. Nele, o cliente escolhe a memória de cada bot, de 512 MB (padrão) a 8 GB. Hoje a CPU não chega ao container; na reescrita, chega.
- `maxPlugins` conta só plugins gratuitos, por bot (`server/src/services/Billing.ts:77`).
- Taxa de 15%, calculada em centavos, e o criador não compra o próprio plugin (`server/routes/plugins/createCheckout.ts:27`).
- Um envio pendente por plugin e criador (`server/routes/plugins/createPublishRequest.ts:42`).
- Um node com bots não pode ser excluído (`server/routes/nodes/delete.ts:17`).

### Distribuição

1. O criador envia o `.js` por `fragment publish` ou pelo painel, em multipart e com até 8 MB. Um só caminho substitui os 6 atuais.
2. A API calcula o `sha256` e pede `plugin.inspect` a um node. O revisor vê o manifesto **extraído do arquivo**, não o declarado pelo autor.
3. O administrador aprova, e a API assina `chave + versão + sha256` com Ed25519. A versão não muda mais; só pode ser retirada.
4. Instalar confere direito, limite e compatibilidade, grava `BotPlugin` e chama `Fleet.apply`.
5. O daemon baixa pela API. O download só é liberado se um bot daquele node usa a versão.

O que a assinatura cobre: troca do arquivo no armazenamento, no cache ou no caminho. Ela **não** protege se alguém controlar a própria API, onde fica a chave.

### Cobrança

- Toda cobrança é em reais (`BRL`). A moeda é fixa no servidor, nunca enviada pelo navegador.
- O comprador escolhe Stripe ou Mercado Pago. Plano: assinatura. Plugin: pagamento único. Uma conta tem no máximo uma assinatura ativa, somando os dois serviços.
- Um plugin só aparece com Mercado Pago se o criador conectou a conta dele.
- Avisos: conferir a assinatura, gravar o ID do evento e aplicar, tudo na mesma transação. Checar `payment_status`, pagamento atrasado, falha, reembolso e contestação. Hoje `checkout.session.completed` basta (`server/routes/fastify/stripeWebhook.ts:30`).
- Vencimento: um job de hora em hora para os bots excedentes por `Fleet.apply`. Hoje só o banco muda (`server/src/services/Billing.ts:128`).

**Repasse manual (vendas pelo Stripe).** Cada venda guarda valor, taxa de 15% e parte do criador. O administrador vê o saldo de cada criador, paga por fora e registra o repasse. Registrar marca as vendas incluídas na mesma transação, e uma venda só entra em um repasse. Um reembolso posterior vira desconto no repasse seguinte. A tarifa do Stripe sai da parte da plataforma.

**Repasse automático (vendas pelo Mercado Pago).** Conferido na documentação oficial em 2026-12-23:

| Tema | O que a documentação diz | Efeito no plano |
|---|---|---|
| [Divisão do pagamento](https://www.mercadopago.com.br/developers/pt/docs/split-payments/split-1-1/integration-configuration/integrate-marketplace) | a comissão vai em `marketplace_fee` (Checkout Pro) ou `application_fee` (Checkout Transparente) | os 15% são retidos na própria venda, sem repasse posterior |
| Tarifa | é descontada do valor recebido pelo vendedor | o criador recebe **menos** de 85%, ao contrário do modo manual. A tela de venda precisa informar |
| [Conta do criador](https://www.mercadopago.com.br/developers/pt/docs/split-payments/split-1-1/prerequisites) | autorização por OAuth e identificação KYC nível 6 | nova tela "Conectar Mercado Pago"; os tokens ficam cifrados no `Vault` |
| Reembolso | proporcional; o total falha se o vendedor não tiver saldo | o reembolso pode ficar pendente, e o administrador é avisado |
| [Assinaturas](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/how-tos/payment-methods-by-country) | cartão de crédito ou saldo na conta; o Pix Automático não é oferecido | planos mensais sem Pix automático |
| [Avisos](https://www.mercadopago.com.br/developers/pt/docs/your-integrations/notifications/webhooks) | assinados em `x-signature` e sem o status do pagamento | consultar a API do Mercado Pago antes de liberar |

Não encontrado na documentação lida: Pix em pagamentos divididos, prazo em que o criador recebe e divisão das contestações. Precisam ser confirmados na etapa 5, antes do código.

Quem não conectar a conta continua no repasse manual. As vendas antigas não são refeitas.

### Tempo real

O painel usa assinaturas do tRPC (SSE), com o mesmo cookie e as mesmas regras de dono: `bots.watch` (status, CPU, memória), `bots.console` e `bots.activity`. O console guarda as últimas 6.000 linhas em memória, como hoje, e se perde ao reiniciar a API.

## Passos

| # | Etapa | Passo | Prova |
|---|---|---|---|
| 1 | 2 | Configuração, banco, primeira migration, login | entrar com o Discord, vincular o Google e entrar por ele na mesma conta; iniciar com segredo de exemplo falha |
| 2 | 2 | Gateway, `Fleet` e nodes | o daemon conecta e aparece online |
| 3 | 2 | Bots: criar, ligar, desligar, excluir, variáveis | excluir no painel remove o container |
| 4 | 3 | `Registry`: envio, inspeção, aprovação, assinatura | reenviar uma versão aprovada é recusado |
| 5 | 3 | Instalar, atualizar e remover plugins | o bot mostra a versão exata instalada |
| 6 | 5 | `Entitlements`, `Billing` e repasse manual | fluxos do Stripe em modo de teste, com avisos repetidos; uma venda repassada não aparece no saldo |
| 7 | 5 | Mercado Pago: conexão do criador, checkout, avisos e reembolso | venda de teste com a taxa retida e a parte do criador na conta dele |

**Testes**
- *Ponto crítico 1:* falha se um usuário conseguir ler ou alterar o bot de outro por qualquer rota de bot. Nada mais avisaria, porque o dono continua vendo tudo certo.
- *Ponto crítico 1:* falha se um node baixar plugin ou receber dados de um bot de outro node.
- *Ponto crítico 1:* falha se um login com o mesmo e-mail entrar na conta de outra pessoa. Nada mais avisaria, porque o login funciona normalmente.
- *Ponto crítico 2:* falha se a mesma venda entrar em dois repasses. Nada mais avisaria, porque o criador recebe a mais.
- *Ponto crítico 2:* falha se um aviso repetido creditar duas vezes ou se um checkout não pago liberar o acesso. Nada mais avisaria, porque o cliente não reclama.

**Migração de dados:** nenhuma. Os planos entram por um seeder.
