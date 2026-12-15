# Deploy

Guia para publicar a API num endereço acessível. Os comandos que exigem login
são marcados com **você roda** — eles pedem credencial da sua conta.

O alvo aqui é Fly.io (aplicação) + Neon (Postgres gerenciado). Qualquer
combinação equivalente serve; o que importa é o que a aplicação espera do
ambiente.

## O que a aplicação precisa do ambiente

| Variável | Obrigatória | Observação |
|---|---|---|
| `DATABASE_URL` | sim (ou o trio `DB_HOST`/`DB_PORT`/`POSTGRES_*`) | connection string do Postgres |
| `DB_SSL` | sim em Postgres gerenciado | `true` liga TLS na conexão |
| `JWT_SECRET` | sim | mínimo 32 caracteres; o boot falha se for menor |
| `PORT` | não | padrão 3000; o Fly injeta 8080 pelo `fly.toml` |
| `TRUST_PROXY_HOPS` | sim atrás de proxy | `1` no Fly (já no `fly.toml`); sem isso o rate limit conta o IP do proxy |
| `AWS_*` | sim | validadas no boot mesmo sem SNS/SQS reais |
| `SNS_TOPIC_ARN` | não | ausente desliga o relay do outbox |
| `SQS_QUEUE_URL` | não | ausente desliga o consumidor do worker |

As demais (`LOG_LEVEL`, `THROTTLE_*`, `REFRESH_TOKEN_DAYS`, `OUTBOX_*`) têm
padrão e já estão no `fly.toml`.

## 1. Banco no Neon

**Você roda:** crie a conta em <https://neon.tech>, crie um projeto e copie a
connection string. Ela tem o formato:

```
postgres://usuario:senha@ep-algo-123.us-east-2.aws.neon.tech/nomedobanco?sslmode=require
```

## 2. Aplicação no Fly

**Você roda:**

```bash
# instala a CLI (uma vez)
# Windows:  iwr https://fly.io/install.ps1 -useb | iex
fly auth login

# cria a app sem subir nada ainda; o nome precisa ser único no Fly
fly launch --no-deploy --name igaming-api --region gru
```

O `fly launch` detecta o `fly.toml` que já está no repositório. Se ele oferecer
criar um Postgres do próprio Fly, recuse — o banco é o do Neon.

## 3. Segredos

**Você roda:**

```bash
fly secrets set \
  DATABASE_URL="postgres://...neon.tech/nomedobanco?sslmode=require" \
  JWT_SECRET="$(openssl rand -hex 48)" \
  AWS_REGION="us-east-1" \
  AWS_ACCESS_KEY_ID="nao-usado" \
  AWS_SECRET_ACCESS_KEY="nao-usado"
```

`AWS_ENDPOINT` fica de fora: vazio usa o endpoint padrão da AWS. As outras
`AWS_*` entram porque `src/config/env.validation.ts` as exige no boot, mesmo sem
SNS e SQS reais. Sem `SNS_TOPIC_ARN`, o relay do outbox se desliga sozinho e
avisa no log — os eventos ficam acumulados em `outbox_messages`, não se perdem.

## 4. Subir

**Você roda:**

```bash
fly deploy
```

O `release_command` do `fly.toml` roda `node dist/orm/migrate.js` **antes** de
trocar as máquinas. Migration que falha aborta o deploy e mantém a versão antiga
no ar.

## 5. Popular com dados de demonstração

Sem dados, o dashboard abre vazio e não demonstra nada.

**Você roda:**

```bash
fly ssh console --command "node dist/orm/seed.js"
```

Isso cria 31 contas, ~580 rodadas e ~3400 apostas ao longo de 60 dias. O login
do painel sai no fim da saída do comando (`operator@seed.local`).

> `npm run seed -- --fresh` **derruba e recria o schema inteiro**. Nunca use a
> flag contra o banco de produção.

## 6. Conferir

```bash
curl https://igaming-api.fly.dev/health/ready
```

Deve responder `200` com `{"status":"ready","database":true}`. Se vier `503`, o
banco não está respondendo — confira `DATABASE_URL` e `DB_SSL=true`.

Depois:

- `https://igaming-api.fly.dev/docs` — Swagger UI
- `https://igaming-api.fly.dev/dashboard/` — painel do operador

```bash
fly logs
```

Os logs saem em JSON de uma linha por evento, com `reqId` em cada request.

## O que fica de fora deste deploy

**Worker de leaderboard.** É um segundo processo (`dist/leaderboard/worker.main.js`).
Para subir junto, use process groups do Fly:

```toml
[processes]
  app = "node dist/main.js"
  worker = "node dist/leaderboard/worker.main.js"
```

Só vale a pena com SNS/SQS reais — sem fila, o worker sobe e fica ocioso.

**SNS e SQS.** Em desenvolvimento é LocalStack. Em produção seriam recursos AWS
de verdade, com `SNS_TOPIC_ARN` e `SQS_QUEUE_URL` apontando para eles e as
credenciais nos secrets. Enquanto não existirem, a API funciona inteira; só o
placar não atualiza.

**LocalStack não vai para produção.** Ele existe só no `docker-compose.yml`.

## Alternativa: Render (plano gratuito)

O `render.yaml` na raiz descreve o serviço. Fly e Render usam o mesmo
`Dockerfile`; o que muda é a forma de rodar as migrations: o plano gratuito do
Render não tem `release_command`, então o `dockerCommand` roda
`node dist/orm/migrate.js` antes de subir a API (migration que falha derruba o
boot e o Render mantém a versão anterior).

**Você roda:**

1. Em <https://dashboard.render.com> escolha **New → Blueprint**, conecte o
   repositório `igaming-api` e confirme o `render.yaml`.
2. Quando o Render pedir `DATABASE_URL`, cole a connection string do Neon. O
   `JWT_SECRET` é gerado pelo próprio Render.
3. Depois do deploy, confira `https://igaming-api.onrender.com/health/ready`
   (o nome final da URL aparece no painel).

Limites do plano gratuito: o serviço dorme após ~15 min sem tráfego e a
primeira requisição seguinte leva cerca de 1 minuto para acordar.

`TRUST_PROXY_HOPS=1` vale para o Render como para o Fly. Se o rate limit de
login parecer contar o IP errado, confira o `req.ip` nos logs antes de mudar o
número de hops.
