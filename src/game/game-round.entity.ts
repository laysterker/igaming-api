import { Collection } from '@mikro-orm/core';
import { randomUUID } from 'node:crypto';
import { InvalidStateTransitionError } from '../common/domain/domain-error';
import type { Bet } from './bet.entity';

export enum RoundStatus {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
  SETTLED = 'SETTLED',
}

export class GameRound {
  id: string = randomUUID();
  status: RoundStatus = RoundStatus.OPEN;
  payoutMultiplierBps!: number;
  winningSelection?: string;
  openedAt: Date = new Date();
  closedAt?: Date;
  settledAt?: Date;
  bets = new Collection<Bet>(this);

  assertAcceptingBets(): void {
    if (this.status !== RoundStatus.OPEN) {
      throw new InvalidStateTransitionError(
        'GameRound',
        this.status,
        'ACCEPTING_BETS',
      );
    }
  }

  close(): void {
    if (this.status !== RoundStatus.OPEN) {
      throw new InvalidStateTransitionError(
        'GameRound',
        this.status,
        RoundStatus.CLOSED,
      );
    }

    this.status = RoundStatus.CLOSED;
    this.closedAt = new Date();
  }

  settle(winningSelection: string): void {
    if (this.status !== RoundStatus.CLOSED) {
      throw new InvalidStateTransitionError(
        'GameRound',
        this.status,
        RoundStatus.SETTLED,
      );
    }

    this.winningSelection = winningSelection;
    this.status = RoundStatus.SETTLED;
    this.settledAt = new Date();
  }
}
