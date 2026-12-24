# packages/cli e CI

A ferramenta de quem escreve plugins e a automação que publica o produto.

## O que está errado hoje

- O build altera o código do autor com expressão regular (`packages/build/src/app.ts:209`) e, quando a inspeção do plugin falha, continua sem manifesto (`packages/build/src/builder.ts:136`).
- `discord.js` vai embutido em cada plugin (`packages/build/src/release.ts:20`), o que deve quebrar as comparações `instanceof`.
- A assinatura existe, mas nunca é ativada (`packages/build/src/release.ts:67`).
- A interface de terminal ainda oferece o serviço `node`, já removido (`packages/build/src/tui/app.ts:140`), e usa a pasta errada para achar os plugins (`packages/build/src/dev/plugins.ts:8`).
- As 10 execuções da CI de build entre 27/04 e 09/05/2026 falharam, e não houve outras.
- Existem cinco "versões do core" sem relação entre si.

## Desenho

| Comando | Faz |
|---|---|
| `fragment build` | gera o registro das pastas fora de `src/`, compila um `.js` e o `manifest.json`; falha se `inspect()` falhar |
| `fragment dev` | inicia o bot local com o plugin e recarrega ao salvar, sem API nem Docker; lê o token do `.env` |
| `fragment publish` | compila, envia o `.js` para a API com a chave do criador e mostra chave do plugin, versão e situação da análise |
| `fragment migrate` | converte um plugin 1.x: troca imports e `dependencies.core` |
| `fragment migration <nome>` | gera a migration a partir das entidades |

`discord.js`, `typeorm`, `reflect-metadata` e o SDK são sempre externos, com a mesma lista em desenvolvimento e produção. O bot os fornece.

`fragment dev` precisa funcionar fora deste repositório, então baixa a imagem do bot ou usa `apps/bot` quando está dentro dele.

`fragment publish` lê do `.env` do plugin (ou de `.env.development` e `.env.local`, como o `fragment dev`):

| Variável | Valor |
|---|---|
| `FRAGMENT_KEY` | chave da conta com o escopo `plugins:publish`; nunca é argumento do comando nem aparece na saída |
| `FRAGMENT_API_URL` | endereço da API, como `https://fragment.exemplo.com` |

Uma variável definida só no terminal não é lida: o lint não dá a `packages/cli` um lugar para ler o ambiente. Sem uma das duas, com a API fora do ar, com a compilação quebrada ou com o envio recusado, o comando mostra o motivo e termina com código diferente de 0.

**Repositório**
- Workspaces do Bun com todas as versões compartilhadas no `catalog` e o Bun fixado em `packageManager`.
- Um `tsconfig.base.json` e um `eslint.config.js` na raiz, sem pacote de configuração.
- `bun run dev` inicia MariaDB (Docker Compose), API, painel e daemon. A interface de terminal sai.
- Uma versão para o produto e outra, semver própria, para o SDK. É a do SDK que decide se um plugin é compatível.

**CI em cada PR**
1. `bun install --frozen-lockfile`, lint, tipos e testes.
2. `cargo fmt --check`, `clippy -D warnings`, `cargo test`.
3. Gerar de novo os schemas e falhar se houver diferença.
4. **Compilar `base` e carregá-lo na imagem do bot.** Só esta verificação já teria mostrado que nenhum plugin carrega.

**Release por tag:** imagem do bot no GHCR, registro do digest na API com a chave `runtime:publish`, binário do daemon para Linux x64 e arm64 com `sha256`, e unidade do systemd. O administrador promove a versão e libera em lotes, com parada automática se os bots falharem.

## Passos

| # | Etapa | Passo | Prova |
|---|---|---|---|
| 1 | 0 | Workspaces, lint com as regras de dependência, CI | importar `apps/api` no bot faz o lint falhar |
| 2 | 1 | `build` e `dev` | editar `base` muda a resposta do comando sem reiniciar |
| 3 | 1 | `migrate` e `migration` | `base` e `tickets` atuais convertidos |
| 4 | 3 | `publish` | versão enviada aparece na fila de aprovação |
| 5 | 6 | Release por tag | node novo sobe só com a documentação |

**Testes:** nenhum além do carregamento de `base` na CI.
**Migração de dados:** nenhuma.
