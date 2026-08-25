export class LeaderboardEntry {
  playerId!: string;
  playerName!: string;
  totalWon: number = 0;
  totalWagered: number = 0;
  betsPlaced: number = 0;
  updatedAt: Date = new Date();
}
