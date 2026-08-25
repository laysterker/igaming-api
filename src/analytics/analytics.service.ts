import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { RoundStatus } from '../game/game-round.entity';
import { TimeBucket } from './dto/analytics-query.dto';

export interface DateRange {
  from?: Date;
  to?: Date;
}

const EMPTY_RANGE = 'true';

function num(value: unknown): number {
  return value === null || value === undefined ? 0 : Number(value);
}

function ratio(part: number, total: number): number {
  return total === 0 ? 0 : Math.round((part / total) * 10_000) / 10_000;
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly em: EntityManager) {}

  private range(column: string, range: DateRange, params: unknown[]): string {
    const parts: string[] = [];

    if (range.from) {
      params.push(range.from);
      parts.push(`${column} >= ?`);
    }

    if (range.to) {
      params.push(range.to);
      parts.push(`${column} <= ?`);
    }

    return parts.length > 0 ? parts.join(' and ') : EMPTY_RANGE;
  }

  private run<T>(sql: string, params: unknown[]): Promise<T[]> {
    return this.em.getConnection().execute<T[]>(sql, params);
  }

  async overview(range: DateRange) {
    const betParams: unknown[] = [];
    const betWhere = this.range('b.created_at', range, betParams);

    const [bets] = await this.run<{
      wagered: string;
      paid_out: string;
      bets: string;
      players: string;
      rounds: string;
      won_bets: string;
    }>(
      `select coalesce(sum(b.amount), 0)::bigint      as wagered,
              coalesce(sum(b.payout), 0)::bigint      as paid_out,
              count(*)::bigint                        as bets,
              count(distinct b.player_id)::bigint     as players,
              count(distinct b.round_id)::bigint      as rounds,
              count(*) filter (where b.status = 'WON')::bigint as won_bets
         from bets b
        where ${betWhere}`,
      betParams,
    );

    const ledgerParams: unknown[] = [];
    const ledgerWhere = this.range('l.created_at', range, ledgerParams);

    const [deposits] = await this.run<{ deposited: string }>(
      `select coalesce(sum(l.amount), 0)::bigint as deposited
         from ledger_entries l
        where l.type = 'DEPOSIT' and ${ledgerWhere}`,
      ledgerParams,
    );

    const [exposure] = await this.run<{
      exposure: string;
      wallets: string;
    }>(
      `select coalesce(sum(w.balance), 0)::bigint as exposure,
              count(*)::bigint                    as wallets
         from wallets w`,
      [],
    );

    const roundParams: unknown[] = [];
    const roundWhere = this.range('r.opened_at', range, roundParams);

    const rounds = await this.run<{ status: RoundStatus; total: string }>(
      `select r.status, count(*)::bigint as total
         from game_rounds r
        where ${roundWhere}
        group by r.status`,
      roundParams,
    );

    const wagered = num(bets?.wagered);
    const paidOut = num(bets?.paid_out);
    const betCount = num(bets?.bets);

    return {
      wagered,
      paidOut,
      ggr: wagered - paidOut,
      margin: ratio(wagered - paidOut, wagered),
      bets: betCount,
      wonBets: num(bets?.won_bets),
      winRate: ratio(num(bets?.won_bets), betCount),
      activePlayers: num(bets?.players),
      roundsWithBets: num(bets?.rounds),
      deposited: num(deposits?.deposited),
      walletExposure: num(exposure?.exposure),
      wallets: num(exposure?.wallets),
      roundsByStatus: Object.fromEntries(
        rounds.map((row) => [row.status, num(row.total)]),
      ) as Record<RoundStatus, number>,
    };
  }

  async timeseries(range: DateRange, bucket: TimeBucket) {
    const params: unknown[] = [bucket];
    const where = this.range('b.created_at', range, params);

    const rows = await this.run<{
      bucket: Date;
      wagered: string;
      paid_out: string;
      bets: string;
    }>(
      `select date_trunc(?, b.created_at)         as bucket,
              coalesce(sum(b.amount), 0)::bigint  as wagered,
              coalesce(sum(b.payout), 0)::bigint  as paid_out,
              count(*)::bigint                    as bets
         from bets b
        where ${where}
        group by 1
        order by 1`,
      params,
    );

    return rows.map((row) => ({
      bucket: row.bucket,
      wagered: num(row.wagered),
      paidOut: num(row.paid_out),
      ggr: num(row.wagered) - num(row.paid_out),
      bets: num(row.bets),
    }));
  }

  async rounds(
    range: DateRange,
    status: RoundStatus | undefined,
    limit: number,
    offset: number,
  ) {
    const params: unknown[] = [];
    const filters: string[] = [this.range('r.opened_at', range, params)];

    if (status) {
      params.push(status);
      filters.push('r.status = ?');
    }

    params.push(limit, offset);

    const rows = await this.run<{
      id: string;
      status: RoundStatus;
      payout_multiplier_bps: number;
      winning_selection: string | null;
      opened_at: Date;
      settled_at: Date | null;
      bets: string;
      wagered: string;
      paid_out: string;
    }>(
      `select r.id,
              r.status,
              r.payout_multiplier_bps,
              r.winning_selection,
              r.opened_at,
              r.settled_at,
              count(b.id)::bigint                as bets,
              coalesce(sum(b.amount), 0)::bigint as wagered,
              coalesce(sum(b.payout), 0)::bigint as paid_out
         from game_rounds r
         left join bets b on b.round_id = r.id
        where ${filters.join(' and ')}
        group by r.id
        order by r.opened_at desc
        limit ? offset ?`,
      params,
    );

    return rows.map((row) => ({
      id: row.id,
      status: row.status,
      payoutMultiplierBps: row.payout_multiplier_bps,
      winningSelection: row.winning_selection,
      openedAt: row.opened_at,
      settledAt: row.settled_at,
      bets: num(row.bets),
      wagered: num(row.wagered),
      paidOut: num(row.paid_out),
      ggr: num(row.wagered) - num(row.paid_out),
    }));
  }

  async players(range: DateRange, minBets: number, limit: number) {
    const params: unknown[] = [];
    const where = this.range('b.created_at', range, params);

    params.push(minBets, limit);

    const rows = await this.run<{
      id: string;
      name: string;
      bets: string;
      wagered: string;
      won: string;
      won_bets: string;
    }>(
      `select p.id,
              p.name,
              count(b.id)::bigint                as bets,
              coalesce(sum(b.amount), 0)::bigint as wagered,
              coalesce(sum(b.payout), 0)::bigint as won,
              count(*) filter (where b.status = 'WON')::bigint as won_bets
         from players p
         join bets b on b.player_id = p.id
        where ${where}
        group by p.id, p.name
       having count(b.id) >= ?
        order by (coalesce(sum(b.payout), 0) - coalesce(sum(b.amount), 0)) desc
        limit ?`,
      params,
    );

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      bets: num(row.bets),
      wagered: num(row.wagered),
      won: num(row.won),
      net: num(row.won) - num(row.wagered),
      winRate: ratio(num(row.won_bets), num(row.bets)),
      averageBet:
        num(row.bets) === 0 ? 0 : Math.round(num(row.wagered) / num(row.bets)),
    }));
  }

  async ledgerBreakdown(range: DateRange) {
    const params: unknown[] = [];
    const where = this.range('l.created_at', range, params);

    const rows = await this.run<{
      type: string;
      entries: string;
      total: string;
    }>(
      `select l.type,
              count(*)::bigint                   as entries,
              coalesce(sum(l.amount), 0)::bigint as total
         from ledger_entries l
        where ${where}
        group by l.type
        order by 3 desc`,
      params,
    );

    return rows.map((row) => ({
      type: row.type,
      entries: num(row.entries),
      total: num(row.total),
    }));
  }

  async integrity() {
    const [mismatched] = await this.run<{ total: string }>(
      `select count(*)::bigint as total
         from wallets w
         left join (
           select wallet_id, sum(amount) as soma
             from ledger_entries
            group by wallet_id
         ) l on l.wallet_id = w.id
        where w.balance <> coalesce(l.soma, 0)`,
      [],
    );

    const [betsWithoutDebit] = await this.run<{ total: string }>(
      `select count(*)::bigint as total
         from bets b
        where not exists (
          select 1 from ledger_entries l
           where l.reference_id = b.id and l.type = 'BET_PLACED'
        )`,
      [],
    );

    const [winsWithoutCredit] = await this.run<{ total: string }>(
      `select count(*)::bigint as total
         from bets b
        where b.status = 'WON'
          and b.payout > 0
          and not exists (
            select 1 from ledger_entries l
             where l.reference_id = b.id and l.type = 'BET_WON'
          )`,
      [],
    );

    const [orphanEntries] = await this.run<{ total: string }>(
      `select count(*)::bigint as total
         from ledger_entries l
        where l.type in ('BET_PLACED', 'BET_WON')
          and (
            l.reference_id is null
            or not exists (select 1 from bets b where b.id = l.reference_id)
          )`,
      [],
    );

    const checks = [
      {
        name: 'saldo bate com a soma do ledger',
        failures: num(mismatched?.total),
        detail: 'carteiras cujo balance difere de SUM(ledger_entries.amount)',
      },
      {
        name: 'toda aposta tem debito no ledger',
        failures: num(betsWithoutDebit?.total),
        detail: 'apostas sem lancamento BET_PLACED correspondente',
      },
      {
        name: 'toda aposta vencedora tem credito',
        failures: num(winsWithoutCredit?.total),
        detail: 'apostas WON com payout sem lancamento BET_WON',
      },
      {
        name: 'nenhum lancamento orfao',
        failures: num(orphanEntries?.total),
        detail:
          'lancamentos de aposta cujo reference_id nao aponta para uma aposta',
      },
    ];

    return {
      healthy: checks.every((check) => check.failures === 0),
      checks,
    };
  }
}
