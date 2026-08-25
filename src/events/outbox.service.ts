import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { OutboxMessage } from './outbox-message.entity';
import { RoundSettledEvent } from './event-types';

@Injectable()
export class OutboxService {
  enqueueRoundSettled(em: EntityManager, event: RoundSettledEvent): void {
    const message = new OutboxMessage();
    message.eventId = event.eventId;
    message.type = event.type;
    message.payload = event as unknown as Record<string, unknown>;

    em.persist(message);
  }
}
