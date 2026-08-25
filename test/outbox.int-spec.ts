import { MikroORM } from '@mikro-orm/postgresql';
import type { EntityManager } from '@mikro-orm/postgresql';
import type { ConfigService } from '@nestjs/config';
import { OutboxMessage } from '../src/events/outbox-message.entity';
import { OutboxRelay } from '../src/events/outbox.relay';
import { OutboxService } from '../src/events/outbox.service';
import { ROUND_SETTLED } from '../src/events/event-types';
import type {
  RoundSettledEvent,
  RoundResultLine,
} from '../src/events/event-types';
import type { EventPublisher } from '../src/events/event.publisher';
import { initTestOrm } from './db.util';

let orm: MikroORM;

const config = {
  get: <T>(_key: string, fallback?: T) => fallback,
} as unknown as ConfigService;

function eventoDe(roundId: string, results: RoundResultLine[] = []) {
  return {
    eventId: `${ROUND_SETTLED}:${roundId}`,
    type: ROUND_SETTLED,
    roundId,
    winningSelection: 'vermelho',
    settledAt: new Date().toISOString(),
    results,
  } as RoundSettledEvent;
}

function publisherQueFunciona(recebidos: RoundSettledEvent[]) {
  return {
    publishRoundSettled: (event: RoundSettledEvent) => {
      recebidos.push(event);
      return Promise.resolve();
    },
  } as unknown as EventPublisher;
}

function publisherQueFalha(mensagem: string) {
  return {
    publishRoundSettled: () => Promise.reject(new Error(mensagem)),
  } as unknown as EventPublisher;
}

async function enfileirar(roundId: string): Promise<void> {
  const em = orm.em.fork() as EntityManager;

  await em.transactional((tx) => {
    new OutboxService().enqueueRoundSettled(tx, eventoDe(roundId));
    return Promise.resolve();
  });
}

async function buscar(roundId: string): Promise<OutboxMessage> {
  return orm.em
    .fork()
    .findOneOrFail(OutboxMessage, { eventId: `${ROUND_SETTLED}:${roundId}` });
}

beforeAll(async () => {
  orm = await initTestOrm();
}, 60_000);

afterAll(async () => {
  await orm?.close(true);
});

describe('Outbox (integração, Postgres real)', () => {
  it('enfileira dentro da transacao e marca como publicado ao drenar', async () => {
    const roundId = '11111111-1111-4111-8111-111111111111';
    await enfileirar(roundId);

    const antes = await buscar(roundId);
    expect(antes.publishedAt).toBeFalsy();
    expect(antes.attempts).toBe(0);

    const recebidos: RoundSettledEvent[] = [];
    const relay = new OutboxRelay(
      orm.em.fork(),
      publisherQueFunciona(recebidos),
      config,
    );

    expect(await relay.drainOnce()).toBe(1);

    expect(recebidos).toHaveLength(1);
    expect(recebidos[0].roundId).toBe(roundId);

    const depois = await buscar(roundId);
    expect(depois.publishedAt).toBeInstanceOf(Date);
    expect(depois.lastError).toBeFalsy();
  });

  it('drenar de novo nao republica o que ja foi publicado', async () => {
    const recebidos: RoundSettledEvent[] = [];
    const relay = new OutboxRelay(
      orm.em.fork(),
      publisherQueFunciona(recebidos),
      config,
    );

    expect(await relay.drainOnce()).toBe(0);
    expect(recebidos).toHaveLength(0);
  });

  it('falha no publish deixa a mensagem pendente e registra o motivo', async () => {
    const roundId = '22222222-2222-4222-8222-222222222222';
    await enfileirar(roundId);

    const relay = new OutboxRelay(
      orm.em.fork(),
      publisherQueFalha('SNS fora do ar'),
      config,
    );

    expect(await relay.drainOnce()).toBe(0);

    const falhou = await buscar(roundId);
    expect(falhou.publishedAt).toBeFalsy();
    expect(falhou.attempts).toBe(1);
    expect(falhou.lastError).toContain('SNS fora do ar');

    const recebidos: RoundSettledEvent[] = [];
    const relayBom = new OutboxRelay(
      orm.em.fork(),
      publisherQueFunciona(recebidos),
      config,
    );

    expect(await relayBom.drainOnce()).toBe(1);
    expect((await buscar(roundId)).publishedAt).toBeInstanceOf(Date);
  });

  it('eventId duplicado e recusado pelo banco', async () => {
    const roundId = '33333333-3333-4333-8333-333333333333';
    await enfileirar(roundId);

    await expect(enfileirar(roundId)).rejects.toThrow();
  });
});
