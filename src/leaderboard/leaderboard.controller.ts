import { Controller, Get, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { LeaderboardService } from './leaderboard.service';

export class LeaderboardQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;
}

@Controller('leaderboard')
export class LeaderboardController {
  constructor(private readonly leaderboardService: LeaderboardService) {}

  @Get()
  async top(@Query() query: LeaderboardQueryDto) {
    const entries = await this.leaderboardService.top(query.limit ?? 10);

    return entries.map((entry, index) => ({
      rank: index + 1,
      playerId: entry.playerId,
      playerName: entry.playerName,
      totalWon: entry.totalWon,
      totalWagered: entry.totalWagered,
      betsPlaced: entry.betsPlaced,
      net: entry.totalWon - entry.totalWagered,
      updatedAt: entry.updatedAt,
    }));
  }
}
