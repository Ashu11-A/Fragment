# plugin-ticket

Plugin oficial de atendimento por tickets do Fragment.

## Antes de instalar

O histórico do ticket guarda o texto das mensagens. O Discord só entrega esse texto a bots com a intent **Message Content**:

1. Abra o [portal de desenvolvedores do Discord](https://discord.com/developers/applications) e escolha o aplicativo do bot.
2. Em **Bot**, na parte **Privileged Gateway Intents**, ative **Message Content Intent**.
3. Salve e reinicie o bot.

Sem ela, o Discord recusa a conexão do bot. As outras intents do plugin (`Guilds`, `GuildMessages` e `GuildVoiceStates`) não precisam ser ativadas.

## Equipe

`/ticket manage add-role` e `remove-role` definem os cargos de atendimento. Quem tem um deles assume tickets, adiciona e remove usuários e cria a chamada de voz. Excluir tickets e mudar os cargos exige a permissão de administrador.

O comando `/ticket` aparece para todos os membros, porque os cargos de atendimento o usam. O bot confere a permissão em cada ação.

## Tabelas

| Tabela | Conteúdo |
|---|---|
| `ticket_guilds` | servidores em que o bot está |
| `ticket_configs` | canais e cargos de atendimento de cada servidor |
| `ticket_templates` | painéis que abrem tickets, com as suas perguntas |
| `ticket_tickets` | tickets, com as respostas e a marca de histórico enviado |
| `ticket_claims` | mensagens do canal de atendimento |
| `ticket_messages` | mensagens de cada ticket, uma por linha |

Apagar um painel mantém os tickets abertos por ele. Apagar um ticket apaga as suas mensagens.

Depois de mudar uma entidade, crie a migration com `bun run fragment migration <nome>`.
