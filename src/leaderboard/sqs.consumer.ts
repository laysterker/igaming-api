import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteMessageCommand,
  ReceiveMessageCommand,
  SQSClient,
} from '@aws-sdk/client-sqs';
import type { Message } from '@aws-sdk/client-sqs';
import { MikroORM, RequestContext } from '@mikro-orm/core';
import { ROUND_SETTLED, RoundSettledEvent } from '../events/event-types';
import { LeaderboardService } from './leaderboard.service';

@Injectable()
export class SqsConsumer implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(SqsConsumer.name);
  private readonly client: SQSClient;
  private readonly queueUrl?: string;
  private running = false;
  private loop?: Promise<void>;

  constructor(
    private readonly config: ConfigService,
    private readonly leaderboardService: LeaderboardService,
    private readonly orm: MikroORM,
  ) {
    this.queueUrl = config.get<string>('SQS_QUEUE_URL');
    this.client = new SQSClient({
      region: config.getOrThrow<string>('AWS_REGION'),
      endpoint: config.get<string>('AWS_ENDPOINT') || undefined,
      credentials: {
        accessKeyId: config.getOrThrow<string>('AWS_ACCESS_KEY_ID'),
        secretAccessKey: config.getOrThrow<string>('AWS_SECRET_ACCESS_KEY'),
      },
    });
  }

  onApplicationBootstrap(): void {
    if (!this.queueUrl) {
      this.logger.warn('SQS_QUEUE_URL not set, consumer disabled');
      return;
    }

    this.running = true;
    this.loop = this.poll();
    this.logger.log(`Consuming ${this.queueUrl}`);
  }

  async onModuleDestroy(): Promise<void> {
    this.running = false;
    await this.loop?.catch(() => undefined);
    this.client.destroy();
  }

  private async poll(): Promise<void> {
    while (this.running) {
      try {
        const response = await this.client.send(
          new ReceiveMessageCommand({
            QueueUrl: this.queueUrl,
            MaxNumberOfMessages: 10,
            WaitTimeSeconds: 20,
            VisibilityTimeout: 30,
            MessageSystemAttributeNames: ['ApproximateReceiveCount'],
          }),
        );

        for (const message of response.Messages ?? []) {
          try {
            await RequestContext.create(this.orm.em, () =>
              this.handleMessage(message),
            );
          } catch (error) {
            this.logHandlingFailure(message, error);
          }
        }
      } catch (error) {
        if (!this.running) {
          return;
        }

        this.logger.error(
          'Polling failed, retrying in 5s',
          error instanceof Error ? error.stack : String(error),
        );

        await new Promise((resolve) => setTimeout(resolve, 5000));
      }
    }
  }

  private async handleMessage(message: Message): Promise<void> {
    const event = this.parse(message.Body);

    if (!event) {
      this.logger.warn(`Discarding unparseable message ${message.MessageId}`);
      await this.deleteMessage(message);
      return;
    }

    const applied = await this.leaderboardService.applyRoundSettled(event);

    this.logger.log(
      `${applied ? 'Applied' : 'Skipped duplicate'} ${event.eventId}`,
    );

    await this.deleteMessage(message);
  }

  private parse(body?: string): RoundSettledEvent | null {
    if (!body) {
      return null;
    }

    try {
      const payload = this.unwrapSnsEnvelope(JSON.parse(body));
      return this.isRoundSettled(payload) ? payload : null;
    } catch {
      return null;
    }
  }

  private unwrapSnsEnvelope(parsed: unknown): unknown {
    if (typeof parsed !== 'object' || parsed === null) {
      return parsed;
    }

    const envelope = parsed as { Type?: unknown; Message?: unknown };

    if (
      envelope.Type !== 'Notification' ||
      typeof envelope.Message !== 'string'
    ) {
      return parsed;
    }

    try {
      return JSON.parse(envelope.Message);
    } catch {
      return null;
    }
  }

  private isRoundSettled(value: unknown): value is RoundSettledEvent {
    if (typeof value !== 'object' || value === null) {
      return false;
    }

    const candidate = value as Partial<RoundSettledEvent>;

    return (
      candidate.type === ROUND_SETTLED &&
      typeof candidate.eventId === 'string' &&
      typeof candidate.roundId === 'string' &&
      Array.isArray(candidate.results)
    );
  }

  private logHandlingFailure(message: Message, error: unknown): void {
    const attempt = Number(message.Attributes?.ApproximateReceiveCount ?? '0');

    this.logger.error(
      `Message ${message.MessageId} failed on attempt ${attempt}, ` +
        'not deleting: SQS will redeliver or move it to the DLQ',
      error instanceof Error ? error.stack : String(error),
    );
  }

  private async deleteMessage(message: Message): Promise<void> {
    if (!message.ReceiptHandle) {
      return;
    }

    await this.client.send(
      new DeleteMessageCommand({
        QueueUrl: this.queueUrl,
        ReceiptHandle: message.ReceiptHandle,
      }),
    );
  }
}
