import { MikroORM } from '@mikro-orm/postgresql';
import type { EntityManager } from '@mikro-orm/postgresql';
import { AnalyticsService } from '../src/analytics/analytics.service';
import { TimeBucket } from '../src/analytics/dto/analytics-query.dto';
import { Bet, BetStatus } from '../src/game/bet.entity';
import { GameRound, RoundStatus } from '../src/game/game-round.entity';
import { Player } from '../src/players/player.entity';
import {
  LedgerEntry,
  LedgerEntryType,
} from '../src/wallet/ledger-entry.entity';
import { Wallet } from '../src/wallet/wallet.entity';
import { initTestOrm } from './db.util';

let orm: MikroORM;
let analytics: AnalyticsService;

const ONTEM = new Date(Date.now() - 86_400_000);

function novoJogador(em: EntityManager, nome: string, saldo: number) {
  const player = new Player();
  player.email = `${nome.toLowerCase()}@analytics.teste`;
  player.name = nome;
  player.passwordHash = 'irrelevante';

  const wallet = new Wallet();
  wallet.player = player;
  wallet.balance = saldo;

  em.persist([player, wallet]);

  return { player, wallet };
}

function lancamento(
  em: EntityManager,
  wallet: Wallet,
  amount: number,
  type: LedgerEntryType,
  balanceAfter: number,
  referenceId?: string,
) {
  const entry = new LedgerEntry();
  entry.wallet = wallet;
  entry.amount = amount;
  entry.type = type;
  entry.balanceAfter = balanceAfter;
  entry.referenceId = referenceId;
  em.persist(entry);
  return entry;
}

/**
 * Cenario: 2 jogadores depositam 5000 cada. Rodada 2,00x.
 * Ana aposta 1000 e ganha (payout 2000). Bruno aposta 500 e perde.
 * Apostado 1500, pago 2000, GGR -500.
 */
async function cenarioBase(quando = new Date()) {
  const em = orm.em.fork() as EntityManager;

  const ana = novoJogador(em, 'Ana', 6_000);
  const bruno = novoJogador(em, 'Bruno', 4_500);

  const round = new GameRound();
  round.payoutMultiplierBps = 20_000;
  round.status = RoundStatus.SETTLED;
  round.winningSelection = 'vermelho';
  round.openedAt = quando;
  round.closedAt = quando;
  round.settledAt = quando;
  em.persist(round);

  const apostaAna = new Bet();
  apostaAna.round = round;
  apostaAna.player = ana.player;
  apostaAna.amount = 1_000;
  apostaAna.selection = 'vermelho';
  apostaAna.status = BetStatus.WON;
  apostaAna.payout = 2_000;
  apostaAna.createdAt = quando;

  const apostaBruno = new Bet();
  apostaBruno.round = round;
  apostaBruno.player = bruno.player;
  apostaBruno.amount = 500;
  apostaBruno.selection = 'azul';
  apostaBruno.status = BetStatus.LOST;
  apostaBruno.payout = 0;
  apostaBruno.createdAt = quando;

  em.persist([apostaAna, apostaBruno]);

  lancamento(em, ana.wallet, 5_000, LedgerEntryType.DEPOSIT, 5_000);
  lancamento(
    em,
    ana.wallet,
    -1_000,
    LedgerEntryType.BET_PLACED,
    4_000,
    apostaAna.id,
  );
  lancamento(
    em,
    ana.wallet,
    2_000,
    LedgerEntryType.BET_WON,
    6_000,
    apostaAna.id,
  );
  lancamento(em, bruno.wallet, 5_000, LedgerEntryType.DEPOSIT, 5_000);
  lancamento(
    em,
    bruno.wallet,
    -500,
    LedgerEntryType.BET_PLACED,
    4_500,
    apostaBruno.id,
  );

  await em.flush();

  return { ana, bruno, round };
}

beforeAll(async () => {
  orm = await initTestOrm();
  analytics = new AnalyticsService(orm.em);
}, 60_000);

beforeEach(async () => {
  await orm.schema.refresh();
});

afterAll(async () => {
  await orm?.close(true);
});

describe('AnalyticsService (integração)', () => {
  it('overview calcula GGR como apostado menos pago', async () => {
    await cenarioBase();

    const o = await analytics.overview({});

    expect(o.wagered).toBe(1_500);
    expect(o.paidOut).toBe(2_000);
    expect(o.ggr).toBe(-500);
    expect(o.bets).toBe(2);
    expect(o.wonBets).toBe(1);
    expect(o.winRate).toBe(0.5);
    expect(o.activePlayers).toBe(2);
    expect(o.deposited).toBe(10_000);
    expect(o.walletExposure).toBe(10_500);
    expect(o.roundsByStatus.SETTLED).toBe(1);
  });

  it('margem e a razao entre GGR e apostado', async () => {
    await cenarioBase();

    const o = await analytics.overview({});

    expect(o.margin).toBeCloseTo(-500 / 1_500, 4);
  });

  it('filtro de data exclui o que esta fora da janela', async () => {
    await cenarioBase(ONTEM);

    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    const dentro = await analytics.overview({});
    const fora = await analytics.overview({ from: hoje });

    expect(dentro.bets).toBe(2);
    expect(fora.bets).toBe(0);
    expect(fora.wagered).toBe(0);
    expect(fora.ggr).toBe(0);
  });

  it('agrupamento por jogador ordena pelo liquido', async () => {
    await cenarioBase();

    const rows = await analytics.players({}, 0, 10);

    expect(rows).toHaveLength(2);
    expect(rows[0].name).toBe('Ana');
    expect(rows[0].wagered).toBe(1_000);
    expect(rows[0].won).toBe(2_000);
    expect(rows[0].net).toBe(1_000);
    expect(rows[1].name).toBe('Bruno');
    expect(rows[1].net).toBe(-500);
  });

  it('minBets descarta quem apostou pouco', async () => {
    await cenarioBase();

    expect(await analytics.players({}, 2, 10)).toHaveLength(0);
    expect(await analytics.players({}, 1, 10)).toHaveLength(2);
  });

  it('rodadas trazem o agregado das apostas e aceitam filtro de status', async () => {
    await cenarioBase();

    const [round] = await analytics.rounds({}, undefined, 10, 0);

    expect(round.bets).toBe(2);
    expect(round.wagered).toBe(1_500);
    expect(round.paidOut).toBe(2_000);
    expect(round.ggr).toBe(-500);

    expect(await analytics.rounds({}, RoundStatus.OPEN, 10, 0)).toHaveLength(0);
    expect(await analytics.rounds({}, RoundStatus.SETTLED, 10, 0)).toHaveLength(
      1,
    );
  });

  it('timeseries agrupa por dia', async () => {
    await cenarioBase();

    const rows = await analytics.timeseries({}, TimeBucket.DAY);

    expect(rows).toHaveLength(1);
    expect(rows[0].wagered).toBe(1_500);
    expect(rows[0].ggr).toBe(-500);
    expect(rows[0].bets).toBe(2);
  });

  it('ledger soma por tipo de lancamento', async () => {
    await cenarioBase();

    const rows = await analytics.ledgerBreakdown({});
    const porTipo = Object.fromEntries(rows.map((r) => [r.type, r.total]));

    expect(porTipo.DEPOSIT).toBe(10_000);
    expect(porTipo.BET_PLACED).toBe(-1_500);
    expect(porTipo.BET_WON).toBe(2_000);
  });

  it('integridade passa quando a contabilidade fecha', async () => {
    await cenarioBase();

    const result = await analytics.integrity();

    expect(result.healthy).toBe(true);
    expect(result.checks.every((c) => c.failures === 0)).toBe(true);
  });

  it('integridade acusa saldo divergente do ledger', async () => {
    const { ana } = await cenarioBase();

    const em = orm.em.fork();
    const wallet = await em.findOneOrFail(Wallet, { id: ana.wallet.id });
    wallet.balance = 999;
    await em.flush();

    const result = await analytics.integrity();
    const check = result.checks.find((c) => c.name.includes('soma do ledger'));

    expect(result.healthy).toBe(false);
    expect(check?.failures).toBe(1);
  });

  it('integridade acusa aposta sem debito no ledger', async () => {
    const { ana, round } = await cenarioBase();

    const em = orm.em.fork() as EntityManager;
    const orfa = new Bet();
    orfa.round = em.getReference(GameRound, round.id);
    orfa.player = em.getReference(Player, ana.player.id);
    orfa.amount = 100;
    orfa.selection = 'verde';
    em.persist(orfa);
    await em.flush();

    const result = await analytics.integrity();
    const check = result.checks.find((c) =>
      c.name.includes('debito no ledger'),
    );

    expect(result.healthy).toBe(false);
    expect(check?.failures).toBe(1);
  });
});
