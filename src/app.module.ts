import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import mikroOrmConfig from './mikro-orm.config';
import { validateEnv } from './config/env.validation';
import { HealthController } from './health.controller';
import { AuthModule } from './auth/auth.module';
import { PlayersModule } from './players/players.module';
import { WalletModule } from './wallet/wallet.module';
import { GameModule } from './game/game.module';
import { RealtimeModule } from './realtime/realtime.module';
import { EventsModule } from './events/events.module';
import { AnalyticsModule } from './analytics/analytics.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    MikroOrmModule.forRoot(mikroOrmConfig),
    AuthModule,
    PlayersModule,
    WalletModule,
    GameModule,
    RealtimeModule,
    EventsModule,
    AnalyticsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
