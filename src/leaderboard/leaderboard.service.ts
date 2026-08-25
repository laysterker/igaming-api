import { Injectable, Logger } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { RoundSettledEvent } from '../events/event-types';
import { LeaderboardEntry } from './leaderboard-entry.entity';
import { ProcessedEvent } from './processed-event.entity';

@Injectable()
export class LeaderboardService {
  private readonly logger = new Logger(LeaderboardService.name);

  constructor(private readonly em: EntityManager) {}

  async top(limit: number): Promise<LeaderboardEntry[]> {
    return this.em.find(
      LeaderboardEntry,
      {},
      { orderBy: { totalWon: 'DESC', betsPlaced: 'ASC' }, limit },
    );
  }

  async applyRoundSettled(event: RoundSettledEvent): Promise<boolean> {
    return this.em.transactional(async (em) => {
      const alreadyProcessed = await em.findOne(ProcessedEvent, {
        eventId: event.eventId,
      });

      if (alreadyProcessed) {
        this.logger.debug(`Skipping duplicate event ${event.eventId}`);
        return false;
      }

      for (const line of event.results) {
        let entry = await em.findOne(LeaderboardEntry, {
          playerId: line.playerId,
        });

        if (!entry) {
          entry = new LeaderboardEntry();
          entry.playerId = line.playerId;
          entry.playerName = line.playerName;
          em.persist(entry);
        }

        entry.playerName = line.playerName;
        entry.totalWagered += line.wagered;
        entry.totalWon += line.payout;
        entry.betsPlaced += 1;
      }

      const marker = new ProcessedEvent();
      marker.eventId = event.eventId;
      marker.eventType = event.type;
      em.persist(marker);

      await em.flush();

      return true;
    });
  }
}
