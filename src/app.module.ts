import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import mikroOrmConfig from './mikro-orm.config';
import { validateEnv } from './config/env.validation';
import { LoggingModule } from './common/logging/logging.module';
import { HttpThrottlerGuard } from './common/guards/http-throttler.guard';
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
    LoggingModule,
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            ttl: config.get<number>('THROTTLE_TTL', 60_000),
            limit: config.get<number>('THROTTLE_LIMIT', 100),
          },
        ],
      }),
    }),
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
  providers: [{ provide: APP_GUARD, useClass: HttpThrottlerGuard }],
})
export class AppModule {}
