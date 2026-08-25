import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { DomainNotFoundError } from '../common/domain/domain-error';
import { payoutFor } from '../common/money';
import { Player } from '../players/player.entity';
import { LedgerEntryType } from '../wallet/ledger-entry.entity';
import { WalletService } from '../wallet/wallet.service';
import { OutboxService } from '../events/outbox.service';
import {
  ROUND_SETTLED,
  RoundResultLine,
  RoundSettledEvent,
} from '../events/event-types';
import { GameGateway } from '../realtime/game.gateway';
import { Bet, BetStatus } from './bet.entity';
import { GameRound } from './game-round.entity';

@Injectable()
export class RoundsService {
  constructor(
    private readonly em: EntityManager,
    private readonly walletService: WalletService,
    private readonly outbox: OutboxService,
    private readonly gateway: GameGateway,
  ) {}

  async createRound(payoutMultiplierBps: number): Promise<GameRound> {
    const round = new GameRound();
    round.payoutMultiplierBps = payoutMultiplierBps;

    this.em.persist(round);
    await this.em.flush();

    this.gateway.emitRoundOpened({
      roundId: round.id,
      payoutMultiplierBps: round.payoutMultiplierBps,
    });

    return round;
  }

  async findById(id: string): Promise<GameRound> {
    const round = await this.em.findOne(GameRound, { id });

    if (!round) {
      throw new DomainNotFoundError('GameRound', id);
    }

    return round;
  }

  async listBets(roundId: string): Promise<Bet[]> {
    await this.findById(roundId);

    return this.em.find(
      Bet,
      { round: roundId },
      { populate: ['player', 'round'], orderBy: { createdAt: 'ASC' } },
    );
  }

  async placeBet(
    roundId: string,
    playerId: string,
    amount: number,
    selection: string,
    idempotencyKey?: string,
  ): Promise<Bet> {
    const bet = await this.em.transactional(async (em) => {
      const round = await em.findOne(GameRound, { id: roundId });

      if (!round) {
        throw new DomainNotFoundError('GameRound', roundId);
      }

      round.assertAcceptingBets();

      const created = new Bet();
      created.round = round;
      created.player = em.getReference(Player, playerId);
      created.amount = amount;
      created.selection = selection;

      em.persist(created);

      await this.walletService.debit(
        em,
        playerId,
        amount,
        LedgerEntryType.BET_PLACED,
        { referenceId: created.id, idempotencyKey },
      );

      return created;
    });

    this.gateway.emitBetPlaced({
      roundId,
      betId: bet.id,
      playerId,
      amount: bet.amount,
      selection: bet.selection,
    });

    return bet;
  }

  async closeRound(roundId: string): Promise<GameRound> {
    const round = await this.em.transactional(async (em) => {
      const found = await em.findOne(GameRound, { id: roundId });

      if (!found) {
        throw new DomainNotFoundError('GameRound', roundId);
      }

      found.close();

      return found;
    });

    this.gateway.emitRoundClosed({ roundId });

    return round;
  }

  async settleRound(
    roundId: string,
    winningSelection: string,
  ): Promise<{ round: GameRound; event: RoundSettledEvent }> {
    const { round, event } = await this.em.transactional(async (em) => {
      const found = await em.findOne(GameRound, { id: roundId });

      if (!found) {
        throw new DomainNotFoundError('GameRound', roundId);
      }

      found.settle(winningSelection);

      const bets = await em.find(
        Bet,
        { round: roundId, status: BetStatus.PENDING },
        { populate: ['player'], orderBy: { player: 'ASC' } },
      );

      const lines: RoundResultLine[] = [];

      for (const bet of bets) {
        const won = bet.selection === winningSelection;

        if (won) {
          bet.status = BetStatus.WON;
          bet.payout = payoutFor(bet.amount, found.payoutMultiplierBps);

          if (bet.payout > 0) {
            await this.walletService.credit(
              em,
              bet.player.id,
              bet.payout,
              LedgerEntryType.BET_WON,
              {
                referenceId: bet.id,
                idempotencyKey: 'bet-won:' + bet.id,
              },
            );
          }
        } else {
          bet.status = BetStatus.LOST;
          bet.payout = 0;
        }

        lines.push({
          playerId: bet.player.id,
          playerName: bet.player.name,
          wagered: bet.amount,
          payout: bet.payout,
          won,
        });
      }

      const settled: RoundSettledEvent = {
        eventId: ROUND_SETTLED + ':' + found.id,
        type: ROUND_SETTLED,
        roundId: found.id,
        winningSelection,
        settledAt: (found.settledAt ?? new Date()).toISOString(),
        results: lines,
      };

      this.outbox.enqueueRoundSettled(em, settled);

      await em.flush();

      return { round: found, event: settled };
    });

    this.gateway.emitRoundSettled(event);

    return { round, event };
  }
}
