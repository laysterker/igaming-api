export const ROUND_SETTLED = 'RoundSettled';

export interface RoundResultLine {
  playerId: string;
  playerName: string;
  wagered: number;
  payout: number;
  won: boolean;
}

export interface RoundSettledEvent {
  eventId: string;
  type: typeof ROUND_SETTLED;
  roundId: string;
  winningSelection: string;
  settledAt: string;
  results: RoundResultLine[];
}
