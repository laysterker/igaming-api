import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import mikroOrmConfig from '../mikro-orm.config';
import { validateEnv } from '../config/env.validation';
import { LoggingModule } from '../common/logging/logging.module';
import { LeaderboardController } from './leaderboard.controller';
import { LeaderboardEntry } from './leaderboard-entry.entity';
import { LeaderboardService } from './leaderboard.service';
import { ProcessedEvent } from './processed-event.entity';
import { SqsConsumer } from './sqs.consumer';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    LoggingModule,
    MikroOrmModule.forRoot(mikroOrmConfig),
    MikroOrmModule.forFeature([LeaderboardEntry, ProcessedEvent]),
  ],
  controllers: [LeaderboardController],
  providers: [LeaderboardService, SqsConsumer],
})
export class WorkerModule {}
