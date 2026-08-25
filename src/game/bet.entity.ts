import { randomUUID } from 'node:crypto';
import type { Player } from '../players/player.entity';
import type { GameRound } from './game-round.entity';

export enum BetStatus {
  PENDING = 'PENDING',
  WON = 'WON',
  LOST = 'LOST',
}

export class Bet {
  id: string = randomUUID();
  round!: GameRound;
  player!: Player;
  amount!: number;
  selection!: string;
  status: BetStatus = BetStatus.PENDING;
  payout: number = 0;
  createdAt: Date = new Date();
}
