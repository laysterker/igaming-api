import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { WalletModule } from '../wallet/wallet.module';
import { EventsModule } from '../events/events.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { Bet } from './bet.entity';
import { GameRound } from './game-round.entity';
import { RoundsController } from './rounds.controller';
import { RoundsService } from './rounds.service';

@Module({
  imports: [
    MikroOrmModule.forFeature([GameRound, Bet]),
    WalletModule,
    EventsModule,
    RealtimeModule,
  ],
  controllers: [RoundsController],
  providers: [RoundsService],
  exports: [RoundsService],
})
export class GameModule {}
