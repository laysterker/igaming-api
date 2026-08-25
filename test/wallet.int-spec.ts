import { MikroORM } from '@mikro-orm/postgresql';
import type { EntityManager } from '@mikro-orm/postgresql';
import { InsufficientFundsError } from '../src/common/domain/domain-error';
import {
  LedgerEntry,
  LedgerEntryType,
} from '../src/wallet/ledger-entry.entity';
import { Wallet } from '../src/wallet/wallet.entity';
import { WalletService } from '../src/wallet/wallet.service';
import { initTestOrm, seedPlayerWithBalance } from './db.util';

let orm: MikroORM;

function debitInNewTransaction(
  playerId: string,
  amount: number,
  idempotencyKey?: string,
) {
  const em = orm.em.fork() as EntityManager;
  const service = new WalletService(em);

  return em.transactional((tx) =>
    service.debit(tx, playerId, amount, LedgerEntryType.BET_PLACED, {
      idempotencyKey,
    }),
  );
}

async function balanceOf(playerId: string): Promise<number> {
  const wallet = await orm.em
    .fork()
    .findOneOrFail(Wallet, { player: playerId });
  return wallet.balance;
}

async function ledgerSumOf(playerId: string): Promise<number> {
  const em = orm.em.fork();
  const wallet = await em.findOneOrFail(Wallet, { player: playerId });
  const entries = await em.find(LedgerEntry, { wallet: wallet.id });

  return entries.reduce((total, entry) => total + entry.amount, 0);
}

beforeAll(async () => {
  orm = await initTestOrm();
}, 60_000);

afterAll(async () => {
  await orm?.close(true);
});

describe('WalletService (integração, Postgres real)', () => {
  it('credita e mantem o saldo igual a soma do ledger', async () => {
    const { playerId } = await seedPlayerWithBalance(orm, 0);
    const service = new WalletService(orm.em.fork());

    await service.deposit(playerId, 10_000);

    expect(await balanceOf(playerId)).toBe(10_000);
    expect(await ledgerSumOf(playerId)).toBe(10_000);
  });

  it('debita e grava balanceAfter coerente', async () => {
    const { playerId } = await seedPlayerWithBalance(orm, 5_000);

    const entry = await debitInNewTransaction(playerId, 2_000);

    expect(entry.amount).toBe(-2_000);
    expect(entry.balanceAfter).toBe(3_000);
    expect(await balanceOf(playerId)).toBe(3_000);
    expect(await ledgerSumOf(playerId)).toBe(-2_000);
  });

  it('recusa debito acima do saldo e faz rollback', async () => {
    const { playerId } = await seedPlayerWithBalance(orm, 1_000);

    await expect(debitInNewTransaction(playerId, 1_001)).rejects.toBeInstanceOf(
      InsufficientFundsError,
    );

    expect(await balanceOf(playerId)).toBe(1_000);
    expect(await ledgerSumOf(playerId)).toBe(0);
  });

  it('replay da mesma idempotencyKey nao debita duas vezes', async () => {
    const { playerId } = await seedPlayerWithBalance(orm, 5_000);

    const first = await debitInNewTransaction(
      playerId,
      1_000,
      'chave-repetida',
    );
    const second = await debitInNewTransaction(
      playerId,
      1_000,
      'chave-repetida',
    );

    expect(second.id).toBe(first.id);
    expect(await balanceOf(playerId)).toBe(4_000);
  });

  it('duas apostas simultaneas com saldo para uma so: apenas uma passa', async () => {
    const { playerId } = await seedPlayerWithBalance(orm, 1_000);

    const results = await Promise.allSettled([
      debitInNewTransaction(playerId, 1_000),
      debitInNewTransaction(playerId, 1_000),
    ]);

    const aceitos = results.filter((r) => r.status === 'fulfilled');
    const recusados = results.filter((r) => r.status === 'rejected');

    expect(aceitos).toHaveLength(1);
    expect(recusados).toHaveLength(1);
    expect(recusados[0].reason).toBeInstanceOf(InsufficientFundsError);

    expect(await balanceOf(playerId)).toBe(0);
    expect(await ledgerSumOf(playerId)).toBe(-1_000);
  });

  it('pagina por cursor mesmo com created_at empatado', async () => {
    const { playerId } = await seedPlayerWithBalance(orm, 0);
    const em = orm.em.fork();
    const wallet = await em.findOneOrFail(Wallet, { player: playerId });

    const mesmoInstante = new Date('2026-01-01T12:00:00.000Z');
    const total = 25;

    for (let i = 0; i < total; i += 1) {
      const entry = new LedgerEntry();
      entry.wallet = wallet;
      entry.amount = 100;
      entry.type = LedgerEntryType.ADJUSTMENT;
      entry.balanceAfter = (i + 1) * 100;
      entry.createdAt = mesmoInstante;
      em.persist(entry);
    }

    wallet.balance = total * 100;
    await em.flush();

    const service = new WalletService(orm.em.fork());
    const vistos: string[] = [];
    let cursor: string | undefined;

    for (let pagina = 0; pagina < 20; pagina += 1) {
      const page = await service.listEntries(playerId, 7, cursor);

      vistos.push(...page.items.map((item) => item.id));

      if (!page.hasMore) {
        break;
      }

      cursor = page.nextCursor ?? undefined;
    }

    expect(vistos).toHaveLength(total);
    expect(new Set(vistos).size).toBe(total);
  });

  it('dez debitos concorrentes gastam no maximo o saldo disponivel', async () => {
    const { playerId } = await seedPlayerWithBalance(orm, 1_000);

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => debitInNewTransaction(playerId, 200)),
    );

    const aceitos = results.filter((r) => r.status === 'fulfilled').length;

    expect(aceitos).toBe(5);
    expect(await balanceOf(playerId)).toBe(0);
    expect(await ledgerSumOf(playerId)).toBe(-1_000);
  });
});
