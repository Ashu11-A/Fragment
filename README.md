<div align="center">

<img src="./.github/img/logo.png" alt="Fragment" width="250" />

# Fragment

![license-info](https://img.shields.io/badge/license-Ashu11%2D%2DA-a?style=for-the-badge&colorA=302D41&colorB=f9e2af&logoColor=f9e2af&logo=AdBlock)
![stars-infoa](https://img.shields.io/github/stars/Ashu11-A/Fragment?colorA=302D41&colorB=f9e2af&style=for-the-badge)

![Last-Comitt](https://img.shields.io/github/last-commit/Ashu11-A/Fragment?style=for-the-badge&colorA=302D41&colorB=b4befe)
![Comitts Year](https://img.shields.io/github/commit-activity/y/Ashu11-A/Fragment?style=for-the-badge&colorA=302D41&colorB=f9e2af&logoColor=f9e2af)
![reposize-info](https://img.shields.io/github/languages/code-size/Ashu11-A/Fragment?style=for-the-badge&colorA=302D41&colorB=90dceb)

![SourceForge Languages](https://img.shields.io/github/languages/top/Ashu11-A/Fragment?style=for-the-badge&colorA=302D41&colorB=90dceb)

</div>

O Fragment hospeda bots do Discord feitos de plugins. Cada bot roda em um contêiner próprio, e o dono instala e atualiza os plugins pelo painel.

- **API e painel:** contas, bots, loja de plugins e administração.
- **Node:** servidor em que os bots rodam. O daemon do Fragment, instalado nele, cuida dos contêineres.
- **Plugin:** um pacote em TypeScript com comandos, eventos e tabelas.

O plugin oficial [`tickets`](plugins/tickets) faz atendimento por tickets. Os planos pagos, Pro e Enterprise, aumentam os limites de bots, plugins, memória e CPU, com cobrança mensal pelo Stripe ou pelo Mercado Pago.

## Requisitos

Os comandos deste documento rodam no Linux. Para desenvolver, instale:

- `git` e `openssl`;
- [Bun](https://bun.com/docs/installation) 1.4.0;
- [Docker Engine](https://docs.docker.com/engine/install/) 25 ou mais novo, com o Docker Compose, e permissão para o seu usuário rodar `docker`;
- [Rust](https://rust-lang.org/tools/install/) pelo `rustup`, que baixa sozinho a versão certa, e um compilador C, como o do pacote `build-essential` do Debian e do Ubuntu.

As portas 3000, 3306, 5000 e 5173 precisam estar livres.

O login do painel usa um aplicativo do Discord. Crie um no [portal do Discord](https://discord.com/developers/applications) e, em **OAuth2**, copie o **Client ID** e o **Client Secret** e cadastre este endereço em **Redirects**:

```
http://localhost:3000/auth/discord/callback
```

Os servidores de produção têm requisitos próprios, em [docs/deploy.md](docs/deploy.md).

## Desenvolvimento

### 1. Baixar o código

```sh
git clone https://github.com/Ashu11-A/Fragment.git
cd Fragment
bun install
```

Sem outra indicação, os comandos seguintes rodam nesta pasta, a raiz do repositório.

### 2. Obter a imagem do bot

A API precisa do endereço da imagem do bot com o digest, no formato `<imagem>@sha256:<64 dígitos>`. Há duas formas de obtê-lo.

**Das notas de uma versão.** Abra a [lista de versões](https://github.com/Ashu11-A/Fragment/releases) e copie o endereço da seção **Imagem do bot**.

**De uma compilação local.** O digest só existe depois que a imagem passa por um registro, então inicie um na sua máquina:

```sh
docker run --detach --restart unless-stopped --name fragment-registry --publish 127.0.0.1:5000:5000 registry:3
docker build --file apps/bot/Dockerfile --tag 127.0.0.1:5000/fragment-bot:dev .
docker push 127.0.0.1:5000/fragment-bot:dev
docker image inspect 127.0.0.1:5000/fragment-bot:dev --format '{{index .RepoDigests 0}}'
```

O último comando mostra o endereço. Ele só serve para um node na mesma máquina.

### 3. Preencher o `.env`

```sh
install -m 600 apps/api/.env.example apps/api/.env
```

Abra `apps/api/.env` e troque estes valores. Os comentários do arquivo dizem como gerar cada segredo.

| Variável | Valor |
|---|---|
| `MARIADB_PASSWORD` | uma senha gerada. Ela só vale na criação do banco |
| `VAULT_KEYS`, `CREDENTIAL_SECRET`, `SIGNING_KEY` | três segredos gerados. Em `VAULT_KEYS`, mantenha o `k1:` |
| `BOT_IMAGE` | o endereço do passo anterior. A API só o lê na primeira vez que inicia |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | do aplicativo do Discord |
| `GOOGLE_CLIENT_SECRET` | qualquer texto, se você não for usar o login do Google |
| `ADMIN_DISCORD_ID` | o ID da sua conta no Discord. Para copiá-lo, ative o **Modo desenvolvedor** nas configurações avançadas do Discord e clique com o botão direito no seu nome |

Para usar também o login do Google, preencha `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` com um cliente OAuth do [console do Google](https://console.cloud.google.com/apis/credentials) e cadastre nele `http://localhost:3000/auth/google/callback`.

### 4. Iniciar

```sh
bun run dev
```

O comando inicia o MariaDB, a API e o painel. Abra `http://localhost:5173`, entre com o Discord e aceite a licença. O login termina na porta 3000, que mostra só a mensagem `Endereço não encontrado.` enquanto o painel não foi compilado. Volte para `http://localhost:5173`: a sessão já vale lá.

`Ctrl+C` encerra tudo, menos o MariaDB. Para pará-lo, use `docker compose --env-file apps/api/.env stop`.

### 5. Conectar um node local

Na primeira vez, `bun run dev` avisa que não há node e mostra o comando que configura o daemon.

1. No painel, abra **Nodes**, escolha **Criar node**, dê um nome e confirme. Do comando que aparece, copie só o token, que é o texto depois de `--token=`.
2. Em outro terminal, na raiz do repositório, rode o comando mostrado por `bun run dev`, com o token no lugar de `<token>`:

	```sh
	(cd apps/daemon && cargo run --locked -- --config-dir ../../node_modules/.cache/fragment-daemon --data-dir ../../node_modules/.cache/fragment-daemon configure --api http://localhost:3000 --token=<token>)
	```

	A primeira compilação do daemon leva alguns minutos.
3. Pare o `bun run dev` com `Ctrl+C` e rode-o de novo. Agora ele também inicia o daemon, e o node aparece online em **Nodes**.

Esse node serve para trabalhar na API, no painel e no daemon. Os bots criados nele não ficam online, porque `localhost`, dentro do contêiner, não é a sua máquina. Para testar um plugin, siga [Primeiro plugin](#primeiro-plugin), que não usa a API. Para ter bots online, use a API em produção e um node.

## API em produção

A API e o painel rodam em um servidor Linux com Docker Compose, atrás de um proxy reverso com HTTPS. Siga [API e painel em produção](docs/deploy.md#api-e-painel-em-produção), que também explica como [atualizar](docs/deploy.md#atualizar) e o que guardar na [cópia de segurança](docs/deploy.md#cópia-de-segurança).

Para publicar versões do bot e do daemon por tag no GitHub, siga [Publicação de versões](docs/deploy.md#publicação-de-versões).

## Node

Com a API no ar, siga [Node](docs/deploy.md#node) em outro servidor Linux, com systemd e Docker. A seção também explica como [atualizar](docs/deploy.md#atualizar-o-node) e [remover](docs/deploy.md#remover-o-node) um node.

> **Atenção:** o daemon tem poder equivalente ao de root no servidor. Use o node só para o Fragment.

Quando o node aparecer online em **Nodes**, qualquer conta já pode criar um bot em **Bots**.

## Primeiro plugin

O `fragment dev` roda um bot na sua máquina com o plugin e o recarrega quando você salva um arquivo. Ele precisa só do `git`, do Bun e do código baixado com `bun install`, sem API, node ou Docker.

### 1. Criar o bot no Discord

1. No [portal do Discord](https://discord.com/developers/applications), crie um aplicativo só para testes.
2. Em **Bot**, escolha **Reset Token** e copie o token.
3. Abra este endereço, com o ID do aplicativo no lugar de `<id>`, e adicione o bot a um servidor seu:

	```
	https://discord.com/oauth2/authorize?client_id=<id>&scope=bot+applications.commands
	```

### 2. Criar o plugin

Cada plugin é uma pasta em `plugins/`. Crie a do seu:

```sh
mkdir -p plugins/ola/src
```

`plugins/ola/package.json`. O nome sem `plugin-` é a chave do plugin, e a versão identifica cada envio:

```json
{
	"name": "plugin-ola",
	"version": "1.0.0",
	"private": true,
	"type": "module",
	"module": "src/plugin.ts",
	"scripts": {
		"build": "fragment build",
		"dev": "fragment dev",
		"typecheck": "tsc -p ."
	},
	"dependencies": {
		"@fragment/plugin-sdk": "workspace:*",
		"discord.js": "catalog:"
	},
	"devDependencies": {
		"@fragment/cli": "workspace:*"
	}
}
```

`plugins/ola/tsconfig.json`:

```json
{
	"extends": "../../tsconfig.base.json",
	"include": ["src"]
}
```

`plugins/ola/src/plugin.ts`:

```ts
import { Command, definePlugin } from '@fragment/plugin-sdk'

const ola = new Command({
	name: 'ola',
	description: 'Responde com uma saudação',
	async run(interaction) {
		await interaction.reply(`Olá, ${interaction.user.displayName}!`)
	},
})

export default definePlugin({
	sdk: '^2.0.0',
	setup(ctx) {
		ctx.command(ola)
	},
})
```

`plugins/ola/.env`, que o git ignora, com o token do bot:

```
DISCORD_TOKEN=<token>
```

### 3. Rodar

```sh
bun install
cd plugins/ola
bun run dev
```

Quando aparecer uma linha com `"name":"ready"`, use `/ola` no seu servidor: o bot responde com a saudação. Mude o texto em `src/plugin.ts` e salve. Depois de `[bot] Plugin recarregado.`, o comando já responde com o texto novo. `Ctrl+C` encerra o bot.

O plugin [`base`](plugins/base) mostra também um evento e uma tabela.

### 4. Publicar

Para instalar o plugin em um bot do painel, envie-o para análise:

1. No painel, em **Conta**, crie uma chave em **Chaves da CLI**. Se você for administrador, escolha a opção **Enviar plugins para análise**.
2. Acrescente ao `.env` do plugin `FRAGMENT_KEY`, com a chave, e `FRAGMENT_API_URL`, com o endereço da API.
3. Em `plugins/ola`, rode `bunx fragment publish`. A API precisa de um node online para verificar o arquivo.
4. Um administrador aprova a versão em **Análise de plugins**. Depois disso, ela aparece na **Loja**.

## Documentação

- [docs/deploy.md](docs/deploy.md): produção, nodes e publicação de versões.
- [docs/rewrite/README.md](docs/rewrite/README.md): estrutura do código, decisões e o plano de cada módulo.
- [LICENSE.pt-BR.md](LICENSE.pt-BR.md): licença.
