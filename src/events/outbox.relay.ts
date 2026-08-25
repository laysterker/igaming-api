import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EntityManager, LockMode } from '@mikro-orm/postgresql';
import { OutboxMessage } from './outbox-message.entity';
import { RoundSettledEvent } from './event-types';
import { EventPublisher } from './event.publisher';

@Injectable()
export class OutboxRelay implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(OutboxRelay.name);
  private readonly pollMs: number;
  private readonly batchSize: number;
  private readonly enabled: boolean;
  private running = false;
  private loop?: Promise<void>;

  constructor(
    private readonly em: EntityManager,
    private readonly publisher: EventPublisher,
    config: ConfigService,
  ) {
    this.pollMs = config.get<number>('OUTBOX_POLL_MS', 2000);
    this.batchSize = config.get<number>('OUTBOX_BATCH_SIZE', 20);
    this.enabled = Boolean(config.get<string>('SNS_TOPIC_ARN'));
  }

  onApplicationBootstrap(): void {
    if (!this.enabled) {
      this.logger.warn('SNS_TOPIC_ARN not set, outbox relay disabled');
      return;
    }

    this.running = true;
    this.loop = this.run();
    this.logger.log(`Outbox relay polling every ${this.pollMs}ms`);
  }

  async onModuleDestroy(): Promise<void> {
    this.running = false;
    await this.loop?.catch(() => undefined);
  }

  async drainOnce(): Promise<number> {
    return this.em.fork().transactional(async (em) => {
      const pending = await em.find(
        OutboxMessage,
        { publishedAt: null },
        {
          orderBy: { createdAt: 'ASC' },
          limit: this.batchSize,
          lockMode: LockMode.PESSIMISTIC_PARTIAL_WRITE,
        },
      );

      let published = 0;

      for (const message of pending) {
        try {
          await this.publisher.publishRoundSettled(
            message.payload as unknown as RoundSettledEvent,
          );

          message.markPublished();
          published += 1;
        } catch (error) {
          message.markFailed(
            error instanceof Error ? error.message : String(error),
          );

          this.logger.error(
            `Outbox ${message.eventId} failed on attempt ${message.attempts}`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }

      return published;
    });
  }

  private async run(): Promise<void> {
    while (this.running) {
      try {
        await this.drainOnce();
      } catch (error) {
        this.logger.error(
          'Outbox relay tick failed',
          error instanceof Error ? error.stack : String(error),
        );
      }

      await this.sleep(this.pollMs);
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
