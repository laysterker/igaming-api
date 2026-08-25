import { Bet } from './bet.entity';
import { GameRound } from './game-round.entity';

export function toRoundResponse(round: GameRound) {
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

export function toBetResponse(bet: Bet) {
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
