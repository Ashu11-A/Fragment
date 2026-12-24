# CLAUDE.md

O Fragment hospeda bots do Discord feitos de plugins: um contêiner por bot, cuidado por um daemon em cada node. O `README.md` leva dos requisitos ao primeiro plugin. O código anterior à reescrita está no commit `9e895f4`; consulte com `git show 9e895f4:<caminho>`.

## Estrutura
- `apps/`: `api` (Fastify, tRPC e MariaDB), `dashboard` (React), `bot` (processo de cada bot) e `daemon` (Rust, um por node).
- `packages/`: `protocol` (contratos Zod), `plugin-sdk` e `cli` (o comando `fragment`).
- `plugins/`: `base`, o modelo de plugin, e `tickets`, o atendimento por tickets.
- `compose.yaml`: MariaDB e API em produção. O `bun run dev` (`scripts/dev.ts`) usa dele só o MariaDB.
- `.github/scripts/`: passos do `release.yml`, que também rodam localmente.

## Documentos
- `README.md` e `docs/deploy.md` (produção, nodes e publicação de versões) citam comandos, telas e variáveis. Mudou um deles? Atualize o texto.
- `docs/rewrite/README.md`: decisões e ordem das etapas. Na mesma pasta há um documento por módulo: `protocol.md`, `sdk.md`, `bot.md`, `daemon.md`, `api.md`, `dashboard.md`, `cli.md` e `plugins.md`. Leia o do módulo antes de mexer nele.

## Regras verificadas no lint
- Um app não importa outro. Única exceção: o dashboard importa só o tipo do roteador da API.
- Plugins importam só `@fragment/plugin-sdk`, `discord.js` e `typeorm`.
- Variáveis de ambiente são lidas só em `apps/*/src/config.ts`.
- Indentação com 1 tab, aspas simples, sem ponto e vírgula.

## Comandos
Na raiz, salvo indicação:

```sh
bun install
bun run dev         # MariaDB, API, painel e daemon; precisa de apps/api/.env
bun run lint
bun run typecheck
bun test            # menos os testes de apps/api
bun run generate    # depois de mudar packages/protocol/src; versione o resultado
bun run gate        # carrega plugins/base e plugins/tickets na imagem do bot
bun run gate:cloud  # testa API, daemon e bot juntos, com serviços simulados
bun run test        # em apps/api; precisa do MariaDB e das variáveis do job api de .github/workflows/ci.yml
cargo test          # em apps/daemon
bun run build       # em apps/dashboard; a API serve o resultado
```

O Rust gera os tipos a partir de `packages/protocol/schema/`. Mudou uma mensagem? Atualize também `packages/protocol/fixtures/`, lido pelos testes dos dois lados.

O `dev` e o `build` do painel geram `apps/dashboard/src/routeTree.gen.ts` a partir de `src/routes/`. Versione o resultado e não o edite.

TypeORM fica na linha 0.3, porque os plugins existentes importam essa versão diretamente.

<!-- rtk-instructions v2 -->
# RTK (Rust Token Killer) - Token-Optimized Commands

## Golden Rule

**Always prefix commands with `rtk`**. If RTK has a dedicated filter, it uses it. If not, it passes through unchanged. This means RTK is always safe to use.

**Important**: Even in command chains with `&&`, use `rtk`:
```bash
# ❌ Wrong
git add . && git commit -m "msg" && git push

# ✅ Correct
rtk git add . && rtk git commit -m "msg" && rtk git push
```

## RTK Commands by Workflow

### Build & Compile (80-90% savings)
```bash
rtk cargo build         # Cargo build output
rtk cargo check         # Cargo check output
rtk cargo clippy        # Clippy warnings grouped by file (80%)
rtk tsc                 # TypeScript errors grouped by file/code (83%)
rtk lint                # ESLint/Biome violations grouped (84%)
rtk prettier --check    # Files needing format only (70%)
rtk next build          # Next.js build with route metrics (87%)
```

### Test (60-99% savings)
```bash
rtk cargo test          # Cargo test failures only (90%)
rtk go test             # Go test failures only (90%)
rtk jest                # Jest failures only (99.5%)
rtk vitest              # Vitest failures only (99.5%)
rtk playwright test     # Playwright failures only (94%)
rtk pytest              # Python test failures only (90%)
rtk rake test           # Ruby test failures only (90%)
rtk rspec               # RSpec test failures only (60%)
rtk test <cmd>          # Generic test wrapper - failures only
```

### Git (59-80% savings)
```bash
rtk git status          # Compact status
rtk git log             # Compact log (works with all git flags)
rtk git diff            # Compact diff (80%)
rtk git show            # Compact show (80%)
rtk git add             # Ultra-compact confirmations (59%)
rtk git commit          # Ultra-compact confirmations (59%)
rtk git push            # Ultra-compact confirmations
rtk git pull            # Ultra-compact confirmations
rtk git branch          # Compact branch list
rtk git fetch           # Compact fetch
rtk git stash           # Compact stash
rtk git worktree        # Compact worktree
```

Note: Git passthrough works for ALL subcommands, even those not explicitly listed.

### GitHub (26-87% savings)
```bash
rtk gh pr view <num>    # Compact PR view (87%)
rtk gh pr checks        # Compact PR checks (79%)
rtk gh run list         # Compact workflow runs (82%)
rtk gh issue list       # Compact issue list (80%)
rtk gh api              # Compact API responses (26%)
```

### JavaScript/TypeScript Tooling (70-90% savings)
```bash
rtk pnpm list           # Compact dependency tree (70%)
rtk pnpm outdated       # Compact outdated packages (80%)
rtk pnpm install        # Compact install output (90%)
rtk npm run <script>    # Compact npm script output
rtk npx <cmd>           # Compact npx command output
rtk prisma              # Prisma without ASCII art (88%)
```

### Files & Search (60-75% savings)
```bash
rtk ls <path>           # Tree format, compact (65%)
rtk read <file>         # Code reading with filtering (60%)
rtk grep <pattern>      # Search grouped by file (75%)
rtk find <pattern>      # Find grouped by directory (70%)
```

### Analysis & Debug (70-90% savings)
```bash
rtk err <cmd>           # Filter errors only from any command
rtk log <file>          # Deduplicated logs with counts
rtk json <file>         # JSON structure without values
rtk deps                # Dependency overview
rtk env                 # Environment variables compact
rtk summary <cmd>       # Smart summary of command output
rtk diff                # Ultra-compact diffs
```

### Infrastructure (85% savings)
```bash
rtk docker ps           # Compact container list
rtk docker images       # Compact image list
rtk docker logs <c>     # Deduplicated logs
rtk kubectl get         # Compact resource list
rtk kubectl logs        # Deduplicated pod logs
```

### Network (65-70% savings)
```bash
rtk curl <url>          # Compact HTTP responses (70%)
rtk wget <url>          # Compact download output (65%)
```

### Meta Commands
```bash
rtk gain                # View token savings statistics
rtk gain --history      # View command history with savings
rtk discover            # Analyze Claude Code sessions for missed RTK usage
rtk proxy <cmd>         # Run command without filtering (for debugging)
rtk init                # Add RTK instructions to CLAUDE.md
rtk init --global       # Add RTK to ~/.claude/CLAUDE.md
```

## Token Savings Overview

| Category | Commands | Typical Savings |
|----------|----------|-----------------|
| Tests | vitest, playwright, cargo test | 90-99% |
| Build | next, tsc, lint, prettier | 70-87% |
| Git | status, log, diff, add, commit | 59-80% |
| GitHub | gh pr, gh run, gh issue | 26-87% |
| Package Managers | pnpm, npm, npx | 70-90% |
| Files | ls, read, grep, find | 60-75% |
| Infrastructure | docker, kubectl | 85% |
| Network | curl, wget | 65-70% |

Overall average: **60-90% token reduction** on common development operations.
<!-- /rtk-instructions -->