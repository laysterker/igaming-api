import 'dotenv/config';
import { MikroORM } from '@mikro-orm/postgresql';
import config from '../src/mikro-orm.config';
import { Player } from '../src/players/player.entity';
import { Wallet } from '../src/wallet/wallet.entity';

export const TEST_DB_NAME = process.env.POSTGRES_TEST_DB ?? 'igaming_test';

export async function initTestOrm(): Promise<MikroORM> {
  const base = { ...config } as Record<string, unknown>;

  delete base.clientUrl;

  const orm = await MikroORM.init({
    ...(base as typeof config),
    dbName: TEST_DB_NAME,
    debug: false,
    ensureDatabase: true,
  });

  await orm.schema.refresh();

  return orm;
}

export async function seedPlayerWithBalance(
  orm: MikroORM,
  balance: number,
  name = 'Tester',
): Promise<{ playerId: string; walletId: string }> {
  const em = orm.em.fork();

  const player = new Player();
  player.email = `${name.toLowerCase()}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}@teste.com`;
  player.name = name;
  player.passwordHash = 'nao-usado-neste-teste';

  const wallet = new Wallet();
  wallet.player = player;
  wallet.balance = balance;

  em.persist([player, wallet]);
  await em.flush();

  return { playerId: player.id, walletId: wallet.id };
}
