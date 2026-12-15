# igaming-api

[![CI](https://github.com/laysterker/igaming-api/actions/workflows/ci.yml/badge.svg)](https://github.com/laysterker/igaming-api/actions/workflows/ci.yml)

API de um jogo multiplayer com carteira de fichas virtuais. Sem dinheiro real.

A parte que importa aqui não é o CRUD. É manter o saldo correto quando duas
apostas chegam no mesmo milissegundo, não debitar duas vezes quando o cliente
repete um request que deu timeout, e deixar um rastro contábil que aguente
auditoria. O resto existe para dar contexto a isso.

**Stack:** NestJS 11 · TypeScript · MikroORM 7 · PostgreSQL 16 · Socket.IO ·
SNS/SQS via LocalStack · Docker

## Rodando

```bash
cp .env.example .env
# gere o JWT_SECRET: openssl rand -hex 48
docker compose up -d --build
curl localhost:3000/health
```

Sobe quatro containers:

```
api           :3000   HTTP + WebSocket
leaderboard   :3001   worker SQS e leitura do placar
dbigaming     :5433   PostgreSQL 16
localstack    :4566   SNS + SQS
```

O serviço `migrator` aplica as migrations e encerra. A API e o worker esperam ele
sair com código 0 antes de subir (`depends_on: service_completed_successfully`),
então nunca iniciam contra um schema desatualizado.

Para desenvolver com a API no host e só a infra em container:

```bash
docker compose up -d dbigaming localstack
npm ci
npm run migration:up
npm run start:dev          # API    :3000
npm run start:worker:dev   # worker :3001
```

No host o banco está em `localhost:5433`; dentro da rede do compose, em
`dbigaming:5432`. As variáveis são sobrescritas por serviço no
`docker-compose.yml`.

O `.env` é validado no boot (`src/config/env.validation.ts`). Variável faltando
ou `JWT_SECRET` com menos de 32 caracteres derruba a aplicação na largada, em vez
de falhar no meio de um request.

## Painel do operador

`http://localhost:3000/dashboard/` — página estática servida pela própria API,
sem build step e sem dependência de CDN. Os gráficos são SVG gerado à mão.

Mostra GGR e margem do período, volume apostado contra pago ao longo do tempo,
tabela de rodadas e de jogadores, movimento por tipo de lançamento no ledger, e
um painel de integridade que confere se a contabilidade fecha. Filtros por
intervalo de datas, granularidade (hora/dia/semana) e status da rodada.

O acesso exige papel `OPERATOR` — jogador comum leva 403 em todo `/analytics`.
Para promover uma conta:

```bash
npm run build
npm run grant:operator -- seu@email.com
```

O papel entra no JWT, então é preciso fazer login de novo depois de promover.

## Deploy

`fly.toml` na raiz configura a aplicação para Fly.io + Postgres gerenciado
(Neon), com `release_command` rodando as migrations antes de trocar as máquinas
e healthcheck em `/health/ready`.

A conexão aceita `DATABASE_URL` além do trio `DB_HOST`/`DB_PORT`/`POSTGRES_*`, e
`DB_SSL=true` liga TLS — obrigatório em qualquer Postgres gerenciado.

Passo a passo, incluindo os comandos que exigem login: [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Documentação da API

`http://localhost:3000/docs` — Swagger UI gerado do próprio código; o JSON
OpenAPI fica em `/docs-json`.

Os schemas de request saem das classes de DTO via plugin do `@nestjs/swagger`
(`nest-cli.json`), sem precisar repetir decorator em cada campo. Os de resposta
vêm das classes em `*.response.ts`. O botão **Authorize** aceita o `accessToken`
do login e passa a mandar o `Bearer` em todas as chamadas.

Ainda sem schema de corpo: as seis rotas de `/analytics`, que devolvem agregados
montados no service.

## Fluxo de uma aposta

```
POST /rounds/:id/bets
  └─ BEGIN
     ├─ carrega a rodada e checa se aceita aposta   (GameRound.assertAcceptingBets)
     ├─ SELECT ... FOR UPDATE na linha da carteira  (serializa concorrentes)
     ├─ valida saldo                                 (senão InsufficientFundsError + rollback)
     ├─ INSERT em bets
     ├─ INSERT em ledger_entries (amount negativo)
     └─ UPDATE wallets.balance
     COMMIT
```

Liquidar a rodada credita os vencedores pelo mesmo caminho e grava
`RoundSettled` na tabela `outbox_messages` — **dentro da mesma transação**. Um
relay publica no SNS depois do commit; o worker consome da SQS e atualiza o
placar. O evento de WebSocket sai direto, sem outbox, porque é efêmero por
natureza.

## Decisões

**Fichas são inteiros.** `0.1 + 0.2 !== 0.3`, e em dinheiro esse erro acumula.
Saldo, aposta e lançamento são `int`. O multiplicador de pagamento também:
`payout_multiplier_bps` em basis points, `10000 = 1,00x`. Divisão só na hora de
exibir.

**O ledger é append-only.** `ledger_entries` só recebe `INSERT`. Estorno é um
lançamento novo com sinal oposto, nunca `UPDATE`. O histórico registra o que
aconteceu, incluindo os erros — que é o que torna a conta auditável.

**Saldo materializado, protegido por lock pessimista.** `wallets.balance` é
coluna, atualizada na mesma transação do lançamento. Toda escrita passa por um
único método, que abre com `SELECT ... FOR UPDATE` na linha da carteira. A
alternativa (lock otimista) daria mais vazão, mas empurraria o retry para quem
chama — e em carteira a disputa é justamente pela mesma linha.

**Idempotência é garantida pelo banco.** `ledger_entries.idempotency_key` tem
constraint `UNIQUE`. O `SELECT` prévio é otimização; quem arbitra a corrida é o
índice.

**A invariante mora na entidade.** As transições `OPEN → CLOSED → SETTLED` estão
em `GameRound.close()` e `.settle()`, não no service. Não existe caminho no
código que feche a mesma rodada duas vezes, porque não há outro jeito de mudar o
status.

**O domínio não conhece HTTP.** As regras lançam `InsufficientFundsError` e
`InvalidStateTransitionError`; um exception filter traduz para 409/404/400 na
borda. A regra de saldo funcionaria fora de uma API REST.

**A transação é do caso de uso, não da carteira.** `WalletService.debit/credit`
recebem o `EntityManager` em vez de abrir transação própria. É o que permite
debitar e criar a aposta num único `COMMIT`.

**Leitura separada da escrita.** O leaderboard é outro processo, com tabela
própria, alimentado por evento. Consistência eventual no placar; forte no saldo.
São requisitos diferentes e não precisam do mesmo mecanismo.

**O consumidor é idempotente.** SQS entrega pelo menos uma vez. O worker grava o
`eventId` em `processed_events` na mesma transação em que soma os pontos, então
reprocessar não duplica nada.

**Entidades sem ORM.** MikroORM 7 removeu os decorators. As classes em
`*.entity.ts` são puras e os schemas ficam em `src/orm/entities.ts` — o que
resolve o ciclo de import entre entidades que se referenciam e, de quebra, deixa
o domínio livre de dependência de infraestrutura.

## Extrato: paginação por cursor

`GET /wallet/me/ledger` devolve `{ items, hasMore, nextCursor }`. Para a próxima
página, mande o `nextCursor` de volta em `?cursor=`.

O cursor é `base64url` de `createdAt|id`. O `id` não é enfeite: `created_at` não
é único — duas apostas liquidadas no mesmo instante compartilham timestamp — e um
cursor só de data pularia todas as linhas empatadas ao virar a página. A query
compara a tupla inteira (`(created_at, id) < (?, ?)`), que é o que o índice
`ledger_entries_wallet_created_at_id_index` atende.

Não existe `total`. Contar exige varrer a tabela, que é justamente o custo que a
paginação por cursor evita; `hasMore` responde a pergunta que a UI realmente faz.

## Sessão: access token e refresh token

`POST /auth/login` devolve um par. O **access token** é JWT de 1h, stateless. O
**refresh token** é uma string opaca de 48 bytes aleatórios, com linha
correspondente em `refresh_tokens` — e por isso pode ser revogado, o que um JWT
não pode.

O banco guarda `sha256(token)`, nunca o valor. Cada `POST /auth/refresh`
**rotaciona**: revoga o token usado, emite outro e registra em
`replaced_by_token_id` quem substituiu quem.

Apresentar um token já revogado dispara **detecção de reuso**: todos os tokens
ativos daquele jogador são revogados de uma vez, porque ou houve roubo, ou o
cliente está repetindo token antigo — nos dois casos a sessão deixou de ser
confiável.

`POST /auth/logout` revoga o refresh. O access continua válido até expirar; é o
preço do stateless, e a razão de a expiração ser curta.

Janela configurável por `REFRESH_TOKEN_DAYS` (padrão 30).

## Outbox transacional

Liquidar uma rodada muda o banco (saldos, apostas, status) **e** precisa avisar o
mundo. São dois sistemas, e não existe transação que cubra os dois — o problema
clássico de dual-write.

Publicar depois do commit perde o evento se o processo morrer no intervalo.
Publicar antes do commit anuncia algo que pode ser desfeito por um rollback.

A saída é não publicar na hora: `RoundSettled` é gravado em `outbox_messages`
dentro da mesma transação que liquida a rodada. Ou as duas coisas acontecem, ou
nenhuma. Um relay (`src/events/outbox.relay.ts`) varre a tabela e publica no SNS,
marcando `published_at`.

O relay usa `FOR UPDATE SKIP LOCKED` (`LockMode.PESSIMISTIC_PARTIAL_WRITE`), então
várias instâncias da API podem rodar o relay ao mesmo tempo sem publicar a mesma
mensagem duas vezes — cada uma pega as linhas que a outra não travou.

Falha no publish incrementa `attempts` e grava `last_error`; a linha continua
pendente e é tentada de novo no próximo tick. Entrega passa a ser at-least-once,
que é o que o consumidor já esperava — ele deduplica por `eventId` em
`processed_events`.

Ajustável por `OUTBOX_POLL_MS` e `OUTBOX_BATCH_SIZE`.

## Fila e mensagens mortas

`leaderboard-queue` tem `RedrivePolicy` apontando para `leaderboard-dlq` com
`maxReceiveCount=3`. Mensagem que falha três vezes sai da fila principal e vai
para a DLQ, em vez de circular para sempre bloqueando o consumo.

O consumidor trata cada mensagem em `try/catch` isolado: uma mensagem ruim não
derruba o lote inteiro. Em falha ele **não apaga** a mensagem — deixa o SQS
decidir entre reentregar ou mandar para a DLQ — e loga a tentativa atual, lida de
`ApproximateReceiveCount`.

Para inspecionar o que morreu:

```bash
docker compose exec localstack awslocal sqs receive-message   --queue-url http://localhost:4566/000000000000/leaderboard-dlq
```

## Logs

Log estruturado com `pino`. Em produção sai JSON de uma linha por evento, pronto
para ingestão; em desenvolvimento passa por `pino-pretty` (que é
`devDependency`, então não existe na imagem de runtime — o transport só é ligado
quando `NODE_ENV !== 'production'`).

Cada request ganha um **correlation id**. Se o cliente mandar `x-request-id`, ele
é reaproveitado; senão um UUID é gerado. O id volta no header da resposta e
aparece em toda linha de log daquele request, então dá para seguir um erro do
cliente até o banco.

`Authorization`, `cookie`, `set-cookie` e `body.password` são removidos antes de
escrever. `/health`, `/docs` e `/dashboard` ficam fora do log de acesso — sonda
de orquestrador batendo a cada 10s afogaria o resto.

Nível pelo `LOG_LEVEL` (`trace`…`fatal`, ou `silent`). Os testes rodam em
`silent`.

## Endpoints

Tudo sob `/players`, `/wallet` e `/rounds` exige `Authorization: Bearer <token>`.
Todas as rotas HTTP têm rate limit por IP e por rota (`THROTTLE_LIMIT`
requisições a cada `THROTTLE_TTL` ms, padrão 100/min); `/auth/login` é mais
apertado. Estouro devolve `429`. Atrás de proxy (Fly), `TRUST_PROXY_HOPS=1`
faz o limite contar o IP do cliente, não o do proxy.

```
POST   /auth/register          201   cria jogador e carteira na mesma transação
POST   /auth/login             200   { accessToken, refreshToken } · 10/min por IP
POST   /auth/refresh           200   rotaciona o par · 10/min por IP
POST   /auth/logout            204   revoga o refresh token

GET    /analytics/overview     200   OPERATOR · KPIs do período
GET    /analytics/timeseries   200   OPERATOR · ?bucket=hour|day|week
GET    /analytics/rounds       200   OPERATOR · ?status=&limit=&offset=
GET    /analytics/players      200   OPERATOR · ?minBets=&limit=
GET    /analytics/ledger       200   OPERATOR · totais por tipo de lançamento
GET    /analytics/integrity    200   OPERATOR · verificações contábeis

GET    /players                200   ?active=true|false
GET    /players/me             200
GET    /players/:id            200 | 404
DELETE /players/:id            204   desativa; não apaga, o ledger referencia

GET    /wallet/me              200
GET    /wallet/me/ledger       200   ?limit=&cursor= (paginação por cursor)
POST   /wallet/me/deposit      201   aceita header Idempotency-Key

POST   /rounds                 201   OPERATOR · { payoutMultiplierBps }
GET    /rounds/:id             200
GET    /rounds/:id/bets        200
POST   /rounds/:id/bets        201   aceita header Idempotency-Key
POST   /rounds/:id/close       200   OPERATOR
POST   /rounds/:id/settle      200   OPERATOR

GET    /leaderboard            200   porta 3001
GET    /docs                   200   Swagger UI (OpenAPI em /docs-json)
GET    /health                 200   agregado: status, banco e uptime
GET    /health/live            200   liveness: processo de pé, sem tocar no banco
GET    /health/ready           200 | 503   readiness: banco respondendo
```

WebSocket em `ws://localhost:3000/game`, autenticado com o mesmo JWT
(`auth: { token }`). Eventos: `round.opened`, `bet.placed`, `round.closed`,
`round.settled`. Para receber os eventos de uma rodada específica, emita
`round.join` com `{ roundId }`.

### Exemplo

```bash
curl -X POST localhost:3000/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"v@x.com","password":"secret123","name":"Vini"}'

TOKEN=$(curl -s -X POST localhost:3000/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"v@x.com","password":"secret123"}' | jq -r .accessToken)

curl -X POST localhost:3000/wallet/me/deposit -H "Authorization: Bearer $TOKEN" \
  -H 'Idempotency-Key: dep-1' -H 'Content-Type: application/json' -d '{"amount":10000}'
# repita o comando acima: o saldo não muda

RID=$(curl -s -X POST localhost:3000/rounds -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"payoutMultiplierBps":20000}' | jq -r .id)

curl -X POST "localhost:3000/rounds/$RID/bets" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"amount":3000,"selection":"vermelho"}'
curl -X POST "localhost:3000/rounds/$RID/close"  -H "Authorization: Bearer $TOKEN"
curl -X POST "localhost:3000/rounds/$RID/settle" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"winningSelection":"vermelho"}'

curl localhost:3000/wallet/me -H "Authorization: Bearer $TOKEN"   # 13000
curl localhost:3001/leaderboard
```

## Testes

```bash
npm test           # 13 unitários, sem I/O
npm run test:int   # 22 de integração, Postgres real
npm run test:e2e   # 20 e2e, fluxo completo via HTTP
```

Integração e e2e usam o banco `igaming_test`, recriado a cada execução — o banco
de desenvolvimento não é tocado.

O teste que resume o projeto está em `test/wallet.int-spec.ts`: dez débitos
concorrentes de 200 fichas sobre um saldo de 1000, com a asserção de que
exatamente cinco passam. Ele só funciona contra um Postgres de verdade, porque o
que está sendo testado é o `FOR UPDATE` — um repositório mockado não tem lock e
passaria mesmo com o código errado.

O CI (`.github/workflows/ci.yml`) roda lint, build, migrations e as três suítes
contra um Postgres de serviço, e num job paralelo builda a imagem Docker.

> MikroORM 7 é ESM puro, então o Jest roda com `node --experimental-vm-modules`.
> Já está nos scripts.

## Migrations

```bash
npm run migration:create
npm run migration:up
npm run migration:down
```

Vale ler o SQL gerado antes de aplicar: o gerador escreve o que deduziu do diff,
e uma renomeação de coluna vira `DROP` + `ADD`.

## Limitações conhecidas

Coisas deixadas de fora de propósito, em ordem do que eu faria primeiro:

1. **Tracing e métricas.** O log é estruturado e correlacionado, mas não há
   OpenTelemetry nem métricas expostas.

## Licença

MIT — veja [`LICENSE`](LICENSE).
