# apps/dashboard

React + Vite + TanStack Router e Query + tRPC. Painel do cliente, dos criadores de plugins e do administrador.

## O que está errado hoje

- Criar um bot falha: a tela envia `nodeIds`, e a API exige `nodeId` (`dashboard/src/hooks/useBots.ts:117`, `server/routes/bots/create.ts:17`).
- Há links para páginas que não existem, e o compilador não avisa porque o roteador foi declarado sem tipos (`dashboard/src/types/app.ts:54`).
- "Reiniciar" é desligar, esperar 600 ms e ligar pelo navegador (`dashboard/src/hooks/useBots.ts:377`). Fechar a aba no meio deixa o bot desligado.
- Uma falha de rede aparece como lista vazia, e excluir um bot não pede confirmação.
- O token de acesso fica no `localStorage` (`dashboard/src/lib/sessionAccessToken.ts:8`).
- `useBots.ts` reúne nove hooks atrás de `useBot('ação')` (`dashboard/src/hooks/useBots.ts:619`), e planos, usuário e assinaturas têm cópias em dois ou mais lugares.
- Dados falsos: a aba "Database", a saúde do sistema, a busca e o sino de avisos.

## Desenho

```
apps/dashboard/src/
  routes/       arquivos finos: permissão, carregamento e página
  features/     auth, bots, store, publishing, billing, nodes, admin, layout
  shared/ui/    cores, componentes base, confirmação, avisos, esqueleto, paginação
  shared/api.ts cliente tRPC
```

- Os dados do servidor ficam só no TanStack Query, e o tempo real escreve no mesmo cache. Zustand sai: a única preferência local restante é a barra lateral.
- Filtros, abas e páginas ficam na URL.
- Um hook por caso de uso, com nome próprio (`useBotList`, `useBotPower`).
- A sessão fica só no cookie. Sem token no navegador, saem o agendador de renovação e boa parte do `useAuth.tsx`.
- Em produção, a API serve o painel no mesmo endereço. Isso elimina o CORS e o `VITE_SERVER_URL`.

## Telas

| Área | Telas | Etapa |
|---|---|---|
| Entrada | login com Discord ou Google, aceite da licença | 2 |
| Bots | lista; criação; visão geral com CPU, memória e atividade; configuração; console; plugins | 2 e 3 |
| Loja | busca, detalhe com permissões e variáveis pedidas, instalar, comprar, meus plugins | 3 e 5 |
| Publicação | meus plugins, enviar versão, situação da análise, vendas e valor a receber; conectar o Mercado Pago | 3, 5 e 7 |
| Conta | logins vinculados, plano, faturas, sessões, chaves da CLI | 2 e 5 |
| Administração | nodes, versões do bot, fila de aprovação, usuários, repasses | 2, 3 e 5 |

- **Juntar:** as três telas de publicação em uma área e as duas de aprovação em uma fila.
- **Remover:** aba "Database", saúde falsa, busca e sino sem função, preferências que não salvam.
- **Criar bot** não pede mais o node: o sistema escolhe o que tem mais memória livre.

Reaproveita: as cores (`dashboard/src/index.css:7`), os componentes base (`dashboard/src/components/fragment/primitives.tsx`), que o usuário já conhece, e a conferência do pacote antes do envio.

Toda tela segue os critérios de aceite do seu perfil: funciona em 360 px e 1440 px, contraste mínimo de 4,5:1, uso por teclado, e estados de carregando, vazio e erro visíveis.

## Passos

| # | Passo | Prova |
|---|---|---|
| 1 | Base visual, roteador com tipos, login e proteção por papel | um link para rota inexistente não compila; um usuário comum não abre a administração |
| 2 | Bots e nodes | criar, ligar, reiniciar e excluir, com capturas nas duas larguras |
| 3 | Loja, publicação e aprovação | publicar e instalar `base` só pelo painel |
| 4 | Cobrança | assinar e comprar no modo de teste, voltando à tela certa |

**Testes:** nenhum. As falhas aparecem na tela e são conferidas por captura e uso.
**Migração de dados:** nenhuma.
