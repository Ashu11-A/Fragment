# apps/bot

O processo do bot, um por container: conecta à API e ao Discord e hospeda os plugins.

## O que está errado hoje

- Espera a licença sem limite de tempo antes de carregar plugins e conectar ao Discord (`core/src/controller/license.ts:57`), e nenhuma tela responde a esse pedido.
- `validateDependencies` percorre um objeto como se fosse lista e deve lançar erro (`packages/worker/src/controllers/Plugin.ts:204`).
- Os crons nunca iniciam, porque `Crons.register` não tem quem o chame (`packages/discord/src/controllers/Crons.ts:110`).
- O banco usa `synchronize: true` e regrava o arquivo inteiro a cada alteração (`packages/database/src/database.ts:16`). Uma entidade ruim derruba o banco de todos os plugins (`packages/database/src/database.ts:31`).
- Carrega plugin de qualquer caminho ou URL, sem conferir o conteúdo (`packages/worker/src/controllers/Manager.ts:172`).
- Depende do servidor inteiro só por causa dos tipos (`core/src/singletons.ts:6`).

## Desenho

```
apps/bot/
  Dockerfile        Bun com versão fixa, usuário sem root, dependências em /node_modules
  src/index.ts      sequência de início e encerramento
  src/config.ts     FRAGMENT_API_URL, FRAGMENT_CREDENTIAL, FRAGMENT_DATA_DIR
  src/link.ts       WebSocket com a API: hello, reconexão, settings.changed
  src/host/         plugins: loader.ts, scope.ts, router.ts, publisher.ts, scheduler.ts
  src/database/     source.ts, migrator.ts; o adaptador de bun:sqlite fica em @fragment/plugin-sdk/sqlite
```

**Início:** ler configuração → conectar à API e receber token e variáveis → conferir versões dos plugins → migrations → `setup` de cada plugin → conectar ao Discord → publicar comandos → enviar `ready`. No `SIGTERM`: descarregar plugins, fechar o banco e sair.

**Host de plugins**
- Cada plugin tem um `scope` que guarda tudo o que registrou. Descarregar é desfazer o `scope`.
- Ordem pelas dependências, não alfabética. Nome repetido de comando, evento ou componente é recusado, com o nome dos dois plugins.
- Um plugin que falha não derruba os outros. O erro vai no `ready` e aparece no painel.
- Os comandos só são republicados quando a definição muda. O bot nunca apaga comandos de servidor, como a constatic faz ao iniciar.
- Os intents são a união do que os plugins declaram. Os antigos, que não declaram, têm os intents deduzidos dos eventos que usam.
- Crons com `croner`, sem execuções sobrepostas. O agendador atual dispara na hora se o prazo passa de 24,8 dias.

**Roteador próprio, no lugar da constatic:** subcomandos, autocompletar, componentes por ID com parâmetros e os dois tipos de formulário. Hoje a biblioteca entra em `packages/discord/src/app.ts:7`.

**Banco local:** um arquivo SQLite em `/data/bot.db`, no modo WAL, pelo TypeORM com o adaptador já testado.
- Cada plugin tem as próprias migrations e o próprio histórico, `<chave>_migrations`. `synchronize` fica desligado também em desenvolvimento.
- Antes de aplicar migrations, o bot copia o arquivo. Se a versão nova não chegar ao `ready`, a anterior volta com essa cópia. Nada se perde, porque o bot ainda não atendia usuários.

**Modo local**, usado por `fragment dev`: sem API, o token e as variáveis vêm do `.env`. Só é aceito quando `FRAGMENT_CREDENTIAL` não existe.

**Recarga sem reiniciar** só em desenvolvimento. Em produção, trocar um plugin recria o container, o que leva a um único caminho para testar e desfazer.

### Trocas assumidas

- Plugins rodam **no mesmo processo** do bot. Um plugin malicioso controla aquele bot, inclusive o token. Um processo por plugin isolaria melhor, mas obrigaria a reescrever todos os plugins. A proteção vem da aprovação, da assinatura e de a credencial servir só para aquele bot.
- O bot precisa da API para **iniciar**. Um bot já conectado continua funcionando se a API cair. Em troca, o token do Discord nunca passa pelo node nem fica gravado nele.

## Passos

| # | Passo | Prova |
|---|---|---|
| 1 | Host, roteador e publicação de comandos | `base` compilado responde a um comando; descarregar o remove do Discord |
| 2 | Banco, migrations e cópia de segurança | reiniciar mantém os dados; uma migration com erro restaura o arquivo |
| 3 | Conexão com a API e `settings.changed` | mudar uma variável chega a `ctx.env` sem reiniciar |
| 4 | Imagem de container | dentro dela, `message instanceof Message` é verdadeiro em um plugin |

**Testes (ponto crítico 3):**
- Falha se uma migration com erro deixar o banco alterado. Nada mais avisaria, porque só ocorre em uma atualização malsucedida.
- Falha se remover uma coluna da entidade, sem migration, apagar dados. Nada mais avisaria, porque o bot inicia normalmente.

**Migração de dados:** nenhuma.
