# plugins/base e plugins/tickets

## base

Vira um modelo mínimo: um comando, um evento e uma tabela. A CI o compila e carrega a cada PR. Saem a entidade `User`, que é o exemplo do TypeORM (`plugins/base/src/database/entity/User.entry.ts:8`), e os textos de criptografia sem uso.

## tickets: o que está errado hoje

| Problema | Evidência |
|---|---|
| Criar um painel sempre falha ao salvar: a mensagem é enviada, mas nada fica no banco (**testado**) | `plugins/tickets/src/database/entity/Template.entry.ts:83` |
| Qualquer membro pode editar ou apagar o painel: o botão ⚙️ é público e não confere permissão | `plugins/tickets/src/class/TemplateManager.ts:103`, `plugins/tickets/src/discord/components/TemplateActions.ts:39` |
| O canal é apagado **antes** de gerar o histórico; se este falhar, a conversa se perde | `plugins/tickets/src/class/TicketBuilder.ts:227` |
| Cada mensagem regrava o ticket inteiro; duas ao mesmo tempo perdem uma | `plugins/tickets/src/discord/events/messageCreate.ts:13` |
| Tickets sem painel definido são ligados ao primeiro painel do banco, de qualquer servidor (**testado**) | `plugins/tickets/src/class/TicketBuilder.ts:169` |
| Salvar transforma um painel de seleção em painel de botão | `plugins/tickets/src/class/TemplateManager.ts:167` |
| `/ticket manage` aparece no Discord, mas não faz nada | `plugins/tickets/src/discord/commands/ticket.ts:98` |
| Servidores anteriores à instalação do plugin não funcionam | `plugins/tickets/src/discord/events/joinGuild.ts:5` |

## tickets: desenho

```
plugins/tickets/src/
  plugin.ts        definição
  commands/        opções e encaminhamento
  components/      template.ts, ticket.ts, claim.ts
  events/          message.ts, voice.ts, guild.ts
  services/        Template, Ticket, Claim, Transcript, Call
  views/           mensagens e botões
  database/        entity/, migration/
  locales/         pt-BR, en
```

- Só `commands/` e `components/` tocam nas interações do Discord. Os serviços recebem dados e devolvem resultados.
- As mensagens passam a ter tabela própria, `ticket_messages`, com uma linha por mensagem.
- Ciclo: aberto → assumido → fechado → arquivado. Para arquivar: gerar o histórico, enviá-lo, marcar, apagar o canal e só então apagar as linhas. Cada passo pode ser repetido.
- `/ticket manage` é implementado com as 5 opções já declaradas.
- O texto das mensagens é apagado junto com o ticket. O histórico fica no canal de registros do servidor.

**Mantidos:** a chave `ticket`, todos os IDs `/ticket/<nome>` e os nomes das tabelas existentes.

### Regras preservadas

1. Só administradores gerenciam painéis, agora com verificação em **todos** os botões de edição.
2. O canal do ticket é visível para o dono, a equipe e os convidados.
3. O canal de atendimento é visível só para os cargos configurados, que não escrevem nele. Falta hoje uma forma de configurar esses cargos (`plugins/tickets/src/class/ClaimBuilder.ts:119`); entra em `/ticket manage`.
4. Os canais de atendimento e de registros são recriados se forem apagados.
5. Uma pessoa assume cada ticket, e não pode assumi-lo duas vezes.
6. Fechar e excluir são passos separados.
7. Mensagens protegidas são republicadas se alguém as apagar. Na exclusão pelo próprio bot, a linha sai do banco antes da mensagem.
8. Uma chamada de voz por ticket, apagada quando esvazia.
9. O histórico marca as mensagens apagadas e o papel de cada pessoa.

**Mudança proposta:** os campos "Nick" e "Java ou Bedrock" são pedidos e depois descartados (`plugins/tickets/src/discord/components/TemplateActions.ts:293`). O painel passa a definir as próprias perguntas, e as respostas aparecem no ticket.

## Passos

| # | Passo | Prova |
|---|---|---|
| 1 | `base` novo | carrega na CI e responde no Discord |
| 2 | Entidades, primeira migration e serviços | criar e reabrir um painel após reiniciar |
| 3 | Painéis, com permissões | um membro comum recebe recusa em cada botão de edição |
| 4 | Abrir, assumir, fechar e arquivar | fluxo completo com duas contas; falha simulada no envio do histórico não apaga o canal |
| 5 | `/ticket manage`, chamada de voz e republicação | cada opção executada uma vez |

**Testes:** falha se o canal for apagado antes de o histórico ser enviado. Nada mais avisaria, porque só acontece quando o envio falha, e a conversa não volta.
**Migração de dados:** nenhuma.
