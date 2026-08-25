import { ApiProperty } from '@nestjs/swagger';
import { Bet, BetStatus } from './bet.entity';
import { GameRound, RoundStatus } from './game-round.entity';

export class RoundResponse {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: RoundStatus, enumName: 'RoundStatus' })
  status: RoundStatus;

  @ApiProperty({ description: 'Multiplicador de pagamento em basis points' })
  payoutMultiplierBps: number;

  @ApiProperty({ type: String, nullable: true })
  winningSelection: string | null;

  @ApiProperty({ format: 'date-time' })
  openedAt: Date;

  @ApiProperty({ type: Date, nullable: true, format: 'date-time' })
  closedAt: Date | null;

  @ApiProperty({ type: Date, nullable: true, format: 'date-time' })
  settledAt: Date | null;
}

export class BetResponse {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  roundId: string;

  @ApiProperty({ format: 'uuid' })
  playerId: string;

  @ApiProperty({ description: 'Valor apostado em fichas, inteiro' })
  amount: number;

  @ApiProperty()
  selection: string;

  @ApiProperty({ enum: BetStatus, enumName: 'BetStatus' })
  status: BetStatus;

  @ApiProperty({ description: 'Zero enquanto a rodada nao liquida' })
  payout: number;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;
}

export class RoundResultLineResponse {
  @ApiProperty({ format: 'uuid' })
  playerId: string;

  @ApiProperty()
  playerName: string;

  @ApiProperty()
  wagered: number;

  @ApiProperty()
  payout: number;

  @ApiProperty()
  won: boolean;
}

export class SettleRoundResponse {
  @ApiProperty({ type: RoundResponse })
  round: RoundResponse;

  @ApiProperty({ type: [RoundResultLineResponse] })
  results: RoundResultLineResponse[];
}

export function toRoundResponse(round: GameRound): RoundResponse {
  return {
    id: round.id,
    status: round.status,
    payoutMultiplierBps: round.payoutMultiplierBps,
    winningSelection: round.winningSelection ?? null,
    openedAt: round.openedAt,
    closedAt: round.closedAt ?? null,
    settledAt: round.settledAt ?? null,
  };
}

export function toBetResponse(bet: Bet): BetResponse {
  return {
    id: bet.id,
    roundId: bet.round.id,
    playerId: bet.player.id,
    amount: bet.amount,
    selection: bet.selection,
    status: bet.status,
    payout: bet.payout,
    createdAt: bet.createdAt,
  };
}
