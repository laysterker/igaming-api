import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import { RoundSettledEvent } from './event-types';

@Injectable()
export class EventPublisher implements OnModuleDestroy {
  private readonly logger = new Logger(EventPublisher.name);
  private readonly client: SNSClient;
  private readonly topicArn?: string;

  constructor(config: ConfigService) {
    this.topicArn = config.get<string>('SNS_TOPIC_ARN');
    this.client = new SNSClient({
      region: config.getOrThrow<string>('AWS_REGION'),
      endpoint: config.get<string>('AWS_ENDPOINT'),
      credentials: {
        accessKeyId: config.getOrThrow<string>('AWS_ACCESS_KEY_ID'),
        secretAccessKey: config.getOrThrow<string>('AWS_SECRET_ACCESS_KEY'),
      },
    });
  }

  async publishRoundSettled(event: RoundSettledEvent): Promise<void> {
    if (!this.topicArn) {
      this.logger.warn('SNS_TOPIC_ARN not set, skipping publish');
      return;
    }

    try {
      await this.client.send(
        new PublishCommand({
          TopicArn: this.topicArn,
          Message: JSON.stringify(event),
          MessageAttributes: {
            eventType: { DataType: 'String', StringValue: event.type },
          },
        }),
      );
    } catch (error) {
      this.logger.error(
        `Failed to publish ${event.type} for round ${event.roundId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  onModuleDestroy(): void {
    this.client.destroy();
  }
}
