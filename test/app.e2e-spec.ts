import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { MikroORM } from '@mikro-orm/postgresql';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { Player } from '../src/players/player.entity';
import { PlayerRole } from '../src/auth/player-role';
import { OutboxMessage } from '../src/events/outbox-message.entity';
import { DomainExceptionFilter } from '../src/common/filters/domain-exception.filter';
import { initTestOrm } from './db.util';

let app: INestApplication;
let http: any;

const PLAYER = {
  email: 'e2e@teste.com',
  password: 'secret123',
  name: 'Jogador E2E',
};

const OPERATOR = {
  email: 'e2e-operador@teste.com',
  password: 'secret123',
  name: 'Operador E2E',
};

const tokenCache = new Map<string, string>();

async function tokenFor(player = PLAYER): Promise<string> {
  const cached = tokenCache.get(player.email);

  if (cached) {
    return cached;
  }

  const { body } = await request(http)
    .post('/auth/login')
    .send({ email: player.email, password: player.password })
    .expect(200);

  tokenCache.set(player.email, body.accessToken);

  return body.accessToken;
}

async function operatorToken(): Promise<string> {
  await request(http).post('/auth/register').send(OPERATOR).expect(201);

  const em = app.get(MikroORM).em.fork();
  const operador = await em.findOneOrFail(Player, { email: OPERATOR.email });
  operador.role = PlayerRole.OPERATOR;
  await em.flush();

  return tokenFor(OPERATOR);
}

beforeAll(async () => {
  const orm = await initTestOrm();
  await orm.close(true);

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  app = moduleRef.createNestApplication();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new DomainExceptionFilter());

  await app.init();
  http = app.getHttpServer();
}, 90_000);

afterAll(async () => {
  await app?.close();
});

describe('Fluxo completo (e2e)', () => {
  it('GET /health responde ok', async () => {
    const { body } = await request(http).get('/health').expect(200);

    expect(body.status).toBe('ok');
    expect(body.database).toBe(true);
  });

  it('liveness responde sem tocar no banco', async () => {
    const { body } = await request(http).get('/health/live').expect(200);

    expect(body.status).toBe('live');
    expect(body).not.toHaveProperty('database');
  });

  it('readiness confirma o banco', async () => {
    const { body } = await request(http).get('/health/ready').expect(200);

    expect(body).toEqual({ status: 'ready', database: true });
  });

  it('registra o jogador e ja cria a carteira zerada', async () => {
    const { body } = await request(http)
      .post('/auth/register')
      .send(PLAYER)
      .expect(201);

    expect(body.email).toBe(PLAYER.email);
    expect(body).not.toHaveProperty('passwordHash');

    const token = await tokenFor();

    const wallet = await request(http)
      .get('/wallet/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(wallet.body.balance).toBe(0);
  });

  it('recusa email duplicado com 409', async () => {
    await request(http).post('/auth/register').send(PLAYER).expect(409);
  });

  it('recusa payload invalido com 400', async () => {
    await request(http)
      .post('/auth/register')
      .send({ email: 'nao-e-email', password: '123', name: 'x' })
      .expect(400);
  });

  it('login com senha errada devolve 401', async () => {
    await request(http)
      .post('/auth/login')
      .send({ email: PLAYER.email, password: 'senha-errada' })
      .expect(401);
  });

  it('rota protegida sem token devolve 401', async () => {
    await request(http).get('/wallet/me').expect(401);
  });

  it('depositar duas vezes com a mesma Idempotency-Key credita uma vez so', async () => {
    const token = await tokenFor();

    await request(http)
      .post('/wallet/me/deposit')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'e2e-dep-1')
      .send({ amount: 10_000 })
      .expect(201);

    await request(http)
      .post('/wallet/me/deposit')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'e2e-dep-1')
      .send({ amount: 10_000 })
      .expect(201);

    const { body } = await request(http)
      .get('/wallet/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(body.balance).toBe(10_000);
  });

  it('apostar, fechar e liquidar move o saldo pelo ledger', async () => {
    const token = await tokenFor();
    const auth = { Authorization: `Bearer ${token}` };
    const opAuth = { Authorization: `Bearer ${await operatorToken()}` };

    await request(http)
      .post('/rounds')
      .set(auth)
      .send({ payoutMultiplierBps: 20_000 })
      .expect(403);

    const round = await request(http)
      .post('/rounds')
      .set(opAuth)
      .send({ payoutMultiplierBps: 20_000 })
      .expect(201);

    const roundId = round.body.id;
    expect(round.body.status).toBe('OPEN');

    await request(http)
      .post(`/rounds/${roundId}/bets`)
      .set(auth)
      .send({ amount: 3_000, selection: 'vermelho' })
      .expect(201);

    const afterBet = await request(http)
      .get('/wallet/me')
      .set(auth)
      .expect(200);
    expect(afterBet.body.balance).toBe(7_000);

    await request(http)
      .post(`/rounds/${roundId}/bets`)
      .set(auth)
      .send({ amount: 999_999, selection: 'azul' })
      .expect(409);

    await request(http).post(`/rounds/${roundId}/close`).set(auth).expect(403);

    await request(http)
      .post(`/rounds/${roundId}/close`)
      .set(opAuth)
      .expect(200);

    await request(http)
      .post(`/rounds/${roundId}/bets`)
      .set(auth)
      .send({ amount: 100, selection: 'azul' })
      .expect(409);

    const settled = await request(http)
      .post(`/rounds/${roundId}/settle`)
      .set(opAuth)
      .send({ winningSelection: 'vermelho' })
      .expect(200);

    expect(settled.body.round.status).toBe('SETTLED');
    expect(settled.body.results).toEqual([
      expect.objectContaining({ wagered: 3_000, payout: 6_000, won: true }),
    ]);

    await request(http)
      .post(`/rounds/${roundId}/settle`)
      .set(opAuth)
      .send({ winningSelection: 'vermelho' })
      .expect(409);

    const final = await request(http).get('/wallet/me').set(auth).expect(200);
    expect(final.body.balance).toBe(13_000);

    const ledger = await request(http)
      .get('/wallet/me/ledger')
      .set(auth)
      .expect(200);

    const soma = ledger.body.items.reduce(
      (total: number, item: { amount: number }) => total + item.amount,
      0,
    );

    expect(soma).toBe(13_000);
    expect(ledger.body.items.map((i: { type: string }) => i.type)).toEqual([
      'BET_WON',
      'BET_PLACED',
      'DEPOSIT',
    ]);
  });

  it('liquidar grava o evento no outbox na mesma transacao', async () => {
    const em = app.get(MikroORM).em.fork();
    const mensagens = await em.find(OutboxMessage, {});

    expect(mensagens).toHaveLength(1);
    expect(mensagens[0].type).toBe('RoundSettled');
    expect(mensagens[0].attempts).toBe(0);
    expect(mensagens[0].publishedAt).toBeFalsy();
    expect(mensagens[0].payload).toMatchObject({
      winningSelection: 'vermelho',
      type: 'RoundSettled',
    });
  });

  it('extrato pagina por cursor sem repetir nem pular', async () => {
    const auth = { Authorization: `Bearer ${await tokenFor()}` };

    const completo = await request(http)
      .get('/wallet/me/ledger?limit=100')
      .set(auth)
      .expect(200);

    expect(completo.body.hasMore).toBe(false);
    expect(completo.body.nextCursor).toBeNull();

    const esperado = completo.body.items.map((item: { id: string }) => item.id);
    expect(esperado.length).toBeGreaterThanOrEqual(3);

    const coletado: string[] = [];
    let cursor: string | null = null;

    for (let pagina = 0; pagina < 10; pagina += 1) {
      const url = cursor
        ? `/wallet/me/ledger?limit=1&cursor=${encodeURIComponent(cursor)}`
        : '/wallet/me/ledger?limit=1';

      const resposta = await request(http).get(url).set(auth).expect(200);

      coletado.push(
        ...resposta.body.items.map((item: { id: string }) => item.id),
      );

      if (!resposta.body.hasMore) {
        break;
      }

      cursor = resposta.body.nextCursor;
    }

    expect(coletado).toEqual(esperado);
    expect(new Set(coletado).size).toBe(coletado.length);
  });

  it('cursor invalido devolve 400', async () => {
    const auth = { Authorization: `Bearer ${await tokenFor()}` };

    await request(http)
      .get('/wallet/me/ledger?cursor=nao-e-um-cursor-valido')
      .set(auth)
      .expect(400);
  });

  it('analytics exige token e papel OPERATOR', async () => {
    await request(http).get('/analytics/overview').expect(401);

    const tokenDeJogador = await tokenFor();

    await request(http)
      .get('/analytics/overview')
      .set('Authorization', `Bearer ${tokenDeJogador}`)
      .expect(403);
  });

  it('operador ve o agregado do fluxo que acabou de rodar', async () => {
    const orm = app.get(MikroORM);
    const em = orm.em.fork();
    const player = await em.findOneOrFail(Player, { email: PLAYER.email });
    player.role = PlayerRole.OPERATOR;
    await em.flush();

    tokenCache.delete(PLAYER.email);

    const token = await tokenFor();
    const auth = { Authorization: `Bearer ${token}` };

    const overview = await request(http)
      .get('/analytics/overview')
      .set(auth)
      .expect(200);

    expect(overview.body).toMatchObject({
      bets: 1,
      wagered: 3_000,
      paidOut: 6_000,
      ggr: -3_000,
      wonBets: 1,
    });

    const integrity = await request(http)
      .get('/analytics/integrity')
      .set(auth)
      .expect(200);

    expect(integrity.body.healthy).toBe(true);

    const rounds = await request(http)
      .get('/analytics/rounds?status=SETTLED')
      .set(auth)
      .expect(200);

    expect(rounds.body).toHaveLength(1);
    expect(rounds.body[0]).toMatchObject({ bets: 1, wagered: 3_000 });

    await request(http)
      .get('/analytics/rounds?status=BANANA')
      .set(auth)
      .expect(400);
    await request(http)
      .get('/analytics/overview?drop=tudo')
      .set(auth)
      .expect(400);
  });

  it('login devolve par de tokens e o refresh rotaciona', async () => {
    const login = await request(http)
      .post('/auth/login')
      .send({ email: PLAYER.email, password: PLAYER.password })
      .expect(200);

    expect(typeof login.body.accessToken).toBe('string');
    expect(typeof login.body.refreshToken).toBe('string');

    const primeiro = login.body.refreshToken;

    const renovado = await request(http)
      .post('/auth/refresh')
      .send({ refreshToken: primeiro })
      .expect(200);

    expect(renovado.body.refreshToken).not.toBe(primeiro);

    await request(http)
      .get('/wallet/me')
      .set('Authorization', `Bearer ${renovado.body.accessToken}`)
      .expect(200);

    await request(http)
      .post('/auth/refresh')
      .send({ refreshToken: primeiro })
      .expect(401);

    await request(http)
      .post('/auth/refresh')
      .send({ refreshToken: renovado.body.refreshToken })
      .expect(401);
  });

  it('logout revoga o refresh token', async () => {
    const login = await request(http)
      .post('/auth/login')
      .send({ email: PLAYER.email, password: PLAYER.password })
      .expect(200);

    await request(http)
      .post('/auth/logout')
      .send({ refreshToken: login.body.refreshToken })
      .expect(204);

    await request(http)
      .post('/auth/refresh')
      .send({ refreshToken: login.body.refreshToken })
      .expect(401);
  });

  it('GET /players/:id inexistente devolve 404', async () => {
    const token = await tokenFor();

    await request(http)
      .get('/players/00000000-0000-4000-8000-000000000000')
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });

  it('DELETE /players/:id desativa e devolve 204', async () => {
    const token = await tokenFor();
    const auth = { Authorization: `Bearer ${token}` };

    const me = await request(http).get('/players/me').set(auth).expect(200);

    await request(http).delete(`/players/${me.body.id}`).set(auth).expect(204);

    const depois = await request(http)
      .get(`/players/${me.body.id}`)
      .set(auth)
      .expect(200);

    expect(depois.body.active).toBe(false);
  });

  it('rajada de login devolve 429 ao estourar o rate limit', async () => {
    let blocked = false;

    for (let attempt = 0; attempt < 15 && !blocked; attempt += 1) {
      const { status } = await request(http)
        .post('/auth/login')
        .send({ email: PLAYER.email, password: 'senha-errada' });

      blocked = status === 429;
    }

    expect(blocked).toBe(true);
  });
});
