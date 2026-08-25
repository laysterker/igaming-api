import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { EventPublisher } from './event.publisher';
import { OutboxMessage } from './outbox-message.entity';
import { OutboxRelay } from './outbox.relay';
import { OutboxService } from './outbox.service';

@Module({
  imports: [MikroOrmModule.forFeature([OutboxMessage])],
  providers: [EventPublisher, OutboxService, OutboxRelay],
  exports: [EventPublisher, OutboxService, OutboxRelay],
})
export class EventsModule {}
