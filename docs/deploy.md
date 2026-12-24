# Implantação

## API e painel em produção

A API e o painel rodam juntos em um servidor Linux, com o MariaDB ao lado, por Docker Compose. A imagem da API é montada no próprio servidor.

O servidor precisa de:

- `git`, `openssl` e Docker com o Docker Compose;
- as portas 3000 e 3306 livres. Elas só aceitam conexões do próprio servidor;
- um domínio que aponte para ele e um proxy reverso com HTTPS.

Todos os comandos rodam na raiz do repositório.

### 1. Baixar a versão

Se nenhuma versão 2 foi publicada ainda, siga a ordem da [primeira publicação](#primeira-publicação), que começa sem uma versão.

Troque `v2.0.0` pela versão desejada, da [lista de versões](https://github.com/Ashu11-A/Fragment/releases).

```sh
git clone --branch v2.0.0 https://github.com/Ashu11-A/Fragment.git
cd Fragment
```

### 2. Preencher o `.env`

```sh
install -m 600 apps/api/.env.example apps/api/.env
```

Abra `apps/api/.env` e troque os valores. Os comentários do arquivo dizem como gerar cada segredo.

| Variável | Valor em produção |
|---|---|
| `MARIADB_PASSWORD` | uma senha gerada. Ela é gravada quando o banco é criado: mudar só o arquivo depois disso impede a API de entrar no banco |
| `DATABASE_URL`, `HOST` | deixe como estão: o Docker Compose usa os valores certos para o contêiner |
| `PUBLIC_URL` | o endereço com HTTPS que as pessoas abrem, como `https://painel.exemplo.com`. Os nodes também usam este endereço |
| `VAULT_KEYS`, `CREDENTIAL_SECRET`, `SIGNING_KEY` | três segredos gerados |
| `BOT_IMAGE` | a imagem do bot com o digest, copiada das notas da versão. Na [primeira publicação](#primeira-publicação), deixe o valor do arquivo de exemplo |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | do aplicativo criado no [portal do Discord](https://discord.com/developers/applications) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | do cliente OAuth criado no [console do Google](https://console.cloud.google.com/apis/credentials) |
| `ADMIN_DISCORD_ID` | o ID da sua conta no Discord. Ela vira administradora quando entra no painel |

As variáveis de cobrança são opcionais e ficam em [Receber pagamentos](#receber-pagamentos).

Cadastre em cada serviço o endereço de retorno do login:

- Discord: `https://painel.exemplo.com/auth/discord/callback`
- Google: `https://painel.exemplo.com/auth/google/callback`

### 3. Configurar o HTTPS

O proxy reverso recebe o HTTPS e repassa tudo para `127.0.0.1:3000`. Com o [Caddy](https://caddyserver.com/docs/install), que obtém o certificado sozinho, o `Caddyfile` é este:

```
painel.exemplo.com {
	reverse_proxy 127.0.0.1:3000
}
```

Outro proxy precisa aceitar WebSocket em `/gateway`, entregar as respostas de `/trpc` sem buffer e aceitar envios de 9 MB em `/publish`.

### 4. Iniciar

```sh
docker compose --env-file apps/api/.env up --detach --build
```

O comando monta a imagem, inicia o MariaDB e depois a API, que cria as tabelas. Os dois voltam sozinhos quando o servidor reinicia.

Abra `https://painel.exemplo.com/login` e entre com a conta do Discord de `ADMIN_DISCORD_ID`. Se a página não abrir, veja o motivo no registro da API, que também diz qual variável do `.env` está errada:

```sh
docker compose --env-file apps/api/.env logs api
```

### Receber pagamentos

Os planos pagos e os plugins pagos são cobrados pelo Stripe, pelo Mercado Pago ou pelos dois. Um serviço sem as variáveis dele não é oferecido no painel. Com só uma parte delas, a API não inicia.

No `apps/api/.env`, estas variáveis começam comentadas: tire o `# ` do início de cada linha que preencher.

Nos endereços abaixo, troque `<PUBLIC_URL>` pelo valor dessa variável no `.env`.

#### Stripe

1. No painel do Stripe, em **Desenvolvedores > Webhooks**, crie um destino com o endereço `<PUBLIC_URL>/notifications/stripe` e estes eventos:

	- `checkout.session.completed`
	- `checkout.session.async_payment_succeeded`
	- `checkout.session.async_payment_failed`
	- `checkout.session.expired`
	- `invoice.paid`
	- `invoice.payment_failed`
	- `customer.subscription.updated`
	- `customer.subscription.deleted`
	- `charge.refunded`
	- `refund.failed`
	- `charge.dispute.created`
	- `charge.dispute.updated`
	- `charge.dispute.funds_withdrawn`
	- `charge.dispute.closed`

2. Preencha no `apps/api/.env`:

	| Variável | Valor |
	|---|---|
	| `STRIPE_SECRET_KEY` | a chave secreta, de **Desenvolvedores > Chaves de API** |
	| `STRIPE_WEBHOOK_SECRET` | o segredo de assinatura do destino criado no passo 1 |

#### Mercado Pago

1. Em [Suas integrações](https://www.mercadopago.com.br/developers/panel/app), abra a aplicação e cadastre `<PUBLIC_URL>/auth/mercadopago/callback` como endereço de retorno do OAuth. É por ele que os criadores conectam a conta deles.
2. Em **Webhooks > Configurar notificações**, cadastre o endereço `<PUBLIC_URL>/notifications/mercadopago` e escolha os eventos que enviam estes tipos:

	- `payment`: pagamentos;
	- `topic_chargebacks_wh`: contestações;
	- `subscription_authorized_payment`: cobranças mensais das assinaturas;
	- `subscription_preapproval`: mudanças nas assinaturas.

3. Preencha no `apps/api/.env`:

	| Variável | Valor |
	|---|---|
	| `MERCADOPAGO_ACCESS_TOKEN` | o Access Token, de **Credenciais de produção** |
	| `MERCADOPAGO_WEBHOOK_SECRET` | a assinatura secreta, de **Webhooks > Configurar notificações** |
	| `MERCADOPAGO_CLIENT_ID`, `MERCADOPAGO_CLIENT_SECRET` | o Client ID e o Client Secret, de **Credenciais de produção** |

#### Aplicar a mudança

```sh
docker compose --env-file apps/api/.env up --detach
```

O comando recria o contêiner da API com as variáveis novas. Se ela não iniciar, o registro diz qual variável falta:

```sh
docker compose --env-file apps/api/.env logs api
```

### Atualizar

Antes, faça a [cópia de segurança](#cópia-de-segurança). Depois troque `v2.1.0` pela versão nova:

```sh
git fetch --tags
git checkout v2.1.0
docker compose --env-file apps/api/.env up --detach --build
```

O banco e os arquivos dos plugins ficam em volumes do Docker, que a atualização mantém. O painel fica fora do ar enquanto a API reinicia. Os bots continuam rodando.

A versão do bot não muda com esta atualização: um administrador a promove em **Versões do bot**.

> **Atenção:** `docker compose down --volumes` apaga o banco e os arquivos dos plugins, sem volta. Para só parar, use `docker compose --env-file apps/api/.env stop`.

### Cópia de segurança

Guarde sempre os três juntos, fora do servidor:

1. o banco;
2. os arquivos dos plugins;
3. o `apps/api/.env`.

```sh
(
	umask 077
	mkdir -p ~/fragment-backup
	docker compose --env-file apps/api/.env exec -T mariadb sh -c 'exec mariadb-dump --single-transaction --user=fragment --password="$MARIADB_PASSWORD" fragment' > ~/fragment-backup/database.sql
	docker compose --env-file apps/api/.env exec -T api tar --create --directory=/data . > ~/fragment-backup/files.tar
	cp apps/api/.env ~/fragment-backup/env
)
```

A ordem importa: com o banco copiado primeiro, todo plugin que ele cita está nos arquivos. Cada execução substitui a cópia anterior dessa pasta.

O banco guarda os tokens do Discord e as variáveis secretas dos plugins cifrados com `VAULT_KEYS`. **Sem essas chaves, a cópia do banco não recupera nenhum deles:** cada cliente precisa informar de novo o token do bot e as variáveis secretas. Quem tem o banco e o `.env` lê todos eles, então proteja a cópia como uma senha.

## Node

O node é o servidor em que os bots rodam. O daemon do Fragment se conecta à API e cuida dos contêineres dos bots.

O servidor precisa de:

- Linux x64 ou arm64 com systemd e glibc 2.36 ou mais nova, como o Debian 12 ou o Ubuntu 24.04;
- [Docker Engine](https://docs.docker.com/engine/install/) 25 ou mais novo, instalado do repositório do Docker. O pacote `docker.io` do Debian 12 é antigo e não serve: os bots falham ao reiniciar;
- `curl`;
- acesso à internet e ao endereço de `PUBLIC_URL`. Nenhuma porta precisa ser aberta.

> **Atenção:** o daemon usa o grupo `docker`, que equivale a ser root no servidor. Use o node só para o Fragment, sem outros serviços nem dados.

Todos os comandos rodam como root, no mesmo terminal. Abra-o com `sudo -i` ou `su -`.

### 1. Baixar e instalar o daemon

Troque `v2.0.0` pela versão desejada, da [lista de versões](https://github.com/Ashu11-A/Fragment/releases). Em um servidor arm64, troque também `x64` por `arm64`.

```sh
version=v2.0.0
file=fragment-daemon-linux-x64
cd "$(mktemp -d)"
curl --fail --location --remote-name-all "https://github.com/Ashu11-A/Fragment/releases/download/$version/{$file,$file.sha256,fragment-daemon.service}"
```

O próximo comando confere o `sha256` e só instala o daemon se o arquivo estiver íntegro:

```sh
sha256sum --check "$file.sha256" && install -m 755 "$file" /usr/local/bin/fragment-daemon
```

Se ele não mostrar `fragment-daemon-linux-x64: OK`, ou `arm64` no lugar de `x64`, nada foi instalado. Baixe os arquivos de novo antes de continuar.

### 2. Criar o usuário e o serviço

O usuário `fragment` não entra no servidor: não tem senha nem shell de login.

```sh
useradd --system --no-create-home --shell /usr/sbin/nologin --groups docker fragment
install -d -o fragment -g fragment -m 700 /etc/fragment
install -m 644 fragment-daemon.service /etc/systemd/system/
```

### 3. Conectar à API

No painel, como administrador, abra **Nodes**, escolha **Criar node** e copie o comando, que aparece uma única vez. Ele tem esta forma:

```sh
runuser -u fragment -- fragment-daemon configure --api https://painel.exemplo.com --token=<token>
```

O endereço de `--api` precisa ser igual ao `PUBLIC_URL` da API. Com outro endereço, o daemon não consegue baixar os plugins.

O comando grava o token em `/etc/fragment/daemon.toml`, que só o usuário `fragment` e o root leem.

### 4. Iniciar o daemon

```sh
systemctl enable --now fragment-daemon
```

O node aparece online no painel em alguns segundos. O daemon volta sozinho depois de um erro e quando o servidor reinicia. Se o node continuar offline, veja o motivo no registro:

```sh
journalctl --unit fragment-daemon --lines 50 --no-pager
```

### Atualizar o node

Repita o [passo 1](#1-baixar-e-instalar-o-daemon) com a versão nova. Depois, no mesmo terminal:

```sh
install -m 644 fragment-daemon.service /etc/systemd/system/
systemctl daemon-reload
systemctl restart fragment-daemon
```

Os bots continuam rodando durante a atualização.

### Remover o node

1. No painel, abra **Nodes** e escolha **Excluir** no node. **O painel recusa enquanto o node tem bots.** Se ele recusar, pare aqui: os donos precisam excluir esses bots, com o node conectado, antes de você tentar de novo.

2. Com o node excluído do painel, pare o serviço:

	```sh
	systemctl disable --now fragment-daemon
	```

3. Apague os contêineres, as redes e os volumes de bots que restaram.

	> **Atenção:** os volumes `fragment-bot-*` guardam os dados dos clientes, como o banco de cada bot. Não existe cópia deles, e o comando os apaga sem volta. Só continue se o painel aceitou a exclusão do passo 1.

	```sh
	docker ps --all --quiet --filter name=^fragment-bot- | xargs --no-run-if-empty docker rm --force
	docker network ls --quiet --filter name=^fragment-bot- | xargs --no-run-if-empty docker network rm
	docker volume ls --quiet --filter name=^fragment-bot- | xargs --no-run-if-empty docker volume rm
	```

4. Apague o daemon, a configuração e o usuário:

	```sh
	rm -r /etc/systemd/system/fragment-daemon.service /usr/local/bin/fragment-daemon /etc/fragment /var/lib/fragment
	systemctl daemon-reload
	userdel fragment
	```

## Publicação de versões

Uma tag `v<versão>` no GitHub publica a imagem do bot e o daemon, e registra a imagem na API. A tag precisa ser igual à versão de `apps/api`, `apps/bot`, `apps/dashboard` e `apps/daemon`. Isso precisa de três ajustes, feitos uma vez:

1. **Chave da API.** No painel, como administrador, abra **Conta**, vá até **Chaves da CLI** e crie uma chave com a opção **Registrar versões do bot** (`runtime:publish`). Ela aparece uma única vez.
2. **Segredos do repositório.** No GitHub, em **Settings > Secrets and variables > Actions**, crie `FRAGMENT_API_URL`, com o valor de `PUBLIC_URL`, e `FRAGMENT_KEY`, com a chave.
3. **Imagem pública.** O pacote `fragment-bot` nasce privado no GHCR, e os nodes o baixam sem senha. Depois da primeira publicação, abra o pacote no GitHub e, em **Package settings > Change visibility**, escolha **Public**.

### Primeira publicação

A publicação registra a imagem na API, que por isso precisa estar no ar antes da primeira tag. Siga esta ordem:

1. No servidor da API, baixe o código sem escolher uma versão:

	```sh
	git clone https://github.com/Ashu11-A/Fragment.git
	cd Fragment
	```

2. Siga [API e painel em produção](#api-e-painel-em-produção) a partir do [passo 2](#2-preencher-o-env), com o `BOT_IMAGE` do arquivo de exemplo. Ainda não crie nodes nem bots: essa imagem não existe.
3. Crie a chave da API e os segredos do repositório, os ajustes 1 e 2 acima.
4. No servidor, veja com `git rev-parse HEAD` qual commit está no ar. Na sua máquina, em uma cópia do repositório com permissão de envio, crie a tag nesse commit e envie-a:

	```sh
	git fetch origin
	git tag v2.0.0 <commit>
	git push origin v2.0.0
	```

5. Espere o workflow **Release** terminar, na aba **Actions** do GitHub. Se o job `register` falhar, corrija o motivo que ele mostra e escolha **Re-run failed jobs**: não é preciso criar outra tag.
6. Torne pública a imagem, o ajuste 3 acima.
7. No painel, em **Versões do bot**, promova a versão que a publicação registrou. Agora siga [Node](#node) e crie os bots.
