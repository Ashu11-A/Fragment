# apps/daemon

Programa em Rust, um por node. Recebe da API como cada bot deve estar e ajusta o Docker.

## O que está errado hoje

- O limite de memória do plano se perde quando o container é recriado (`daemon/src/docker/plugin.rs:340`, `daemon/src/docker/restore.rs:102`).
- Cada reconexão recria todos os bots do node (`server/src/app.ts:52`).
- Um bot que falha não volta sozinho, e ninguém é avisado (`daemon/src/docker/utils.rs:118`).
- Uma única falha ao restaurar impede o daemon de iniciar (`daemon/src/docker/restore.rs:21`).
- Uma trava global faz um download lento parar todos os bots do node (`daemon/src/command_handlers/container.rs:47`).
- O token do Discord é impresso no log (`daemon/src/docker/plugin.rs:634`), e a conexão não tem criptografia (`daemon/src/network/client.rs:24`).
- Os bots de todos os clientes compartilham a mesma rede (`daemon/src/docker/mod.rs:20`).
- `daemon/src/socket.rs`, com 702 linhas, nem é compilado.

## Desenho

```
apps/daemon/src/
  main.rs  cli.rs  config.rs
  link/         WebSocket: hello, ping, reconexão com espera crescente
  protocol/     tipos gerados de packages/protocol/schema
  instance/     estado desejado, reconciliação, trava por bot
  docker/       único lugar que usa bollard: container, imagem, rede, eventos
  artifact/     download, sha256, assinatura, cache
  store/        SQLite com migrations
```

**Reconciliação.** Para cada bot, compara o estado desejado com o Docker e faz só o necessário:
1. Baixar imagem e plugins para o cache. Conferir `sha256` e assinatura.
2. Gravar os plugins em `/var/lib/fragment/plugins/<bot>/<geração>/<chave>.js` e criar o container novo, sem iniciar. O nome do arquivo vem da chave validada, nunca do autor.
3. Parar o antigo e iniciar o novo.
4. Esperar até 60 s pelo `instance.ready`, que a API envia quando o bot confirma o início. Se o bot falhar, remover o novo, restaurar a cópia do banco e iniciar o antigo. Se a API cair nesse intervalo, o prazo fica suspenso até a reconexão.

**Container**

| Item | Valor |
|---|---|
| Imagem | `fragment-bot` por digest |
| Volume | `fragment-bot-<id>` em `/data`, só com os dados |
| Plugins | pasta da geração, montada em `/plugins` somente para leitura |
| Variáveis | `FRAGMENT_API_URL`, `FRAGMENT_CREDENTIAL`, `FRAGMENT_DATA_DIR` |
| Limites | memória e CPU do plano, 256 processos, sistema de arquivos só leitura fora de `/data` |
| Segurança | sem root, sem capabilities, uma rede por bot |
| Rede | sub-rede `/28` em `198.18.0.0/15`; as faixas padrão do Docker acabam em cerca de 31 redes |
| Reinício | `on-failure`, até 5 tentativas; depois, estado `failed` no painel |

**Estado local:** `/var/lib/fragment/daemon.db` guarda, de cada bot, a última `InstanceSpec`, a do último container criado e a da geração para a qual ele volta se a nova falhar. Assim, os bots voltam após uma queda de energia, desde que a API responda. Reiniciar o daemon **não** reinicia bots saudáveis.

**Credencial do node:** guardada em `/etc/fragment/daemon.toml` com permissão 0600 e enviada só no cabeçalho ou no `hello`. Hoje também vai na URL (`daemon/src/config.rs:42`).

**Inspeção de plugins enviados:** `plugin.inspect` roda `inspect()` em um container descartável, sem rede, sem segredos e com limite de tempo. Assim a API não precisa do Docker.

Reaproveita: o comando `configure` e a conexão sempre iniciada pelo node. O envio de arquivos por tar (`daemon/src/docker/plugin.rs:810`) deixa de ser necessário.

## Passos

| # | Passo | Prova |
|---|---|---|
| 1 | Conexão, `hello` e reconexão | uma credencial errada é recusada com motivo; derrubar a API não derruba os bots |
| 2 | Reconciliação, limites e rede | `docker inspect` mostra o limite do plano, inclusive após recriar |
| 3 | Status, estatísticas e logs | matar o processo do bot aparece no painel e ele volta |
| 4 | Plugins: download, verificação e volta à versão anterior | um plugin que falha no `setup` deixa o bot na versão antiga, com os dados |
| 5 | `plugin.inspect` | um plugin em laço infinito é encerrado no tempo limite |

**Testes (ponto crítico 5):**
- Falha se um arquivo com hash ou assinatura errados for aceito. Nada mais avisaria, porque arquivos corretos continuam funcionando.

**Migração de dados:** nenhuma. Os containers de teste atuais devem ser removidos à mão.
