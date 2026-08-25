import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { PlayerRole } from '../auth/player-role';
import { AnalyticsService } from './analytics.service';
import {
  DateRangeQueryDto,
  PlayersQueryDto,
  RoundsQueryDto,
  TimeBucket,
  TimeseriesQueryDto,
} from './dto/analytics-query.dto';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';

@ApiTags('analytics')
@ApiBearerAuth('bearer')
@Controller('analytics')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(PlayerRole.OPERATOR)
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('overview')
  overview(@Query() query: DateRangeQueryDto) {
    return this.analytics.overview(query);
  }

  @Get('timeseries')
  timeseries(@Query() query: TimeseriesQueryDto) {
    return this.analytics.timeseries(query, query.bucket ?? TimeBucket.DAY);
  }

  @Get('rounds')
  rounds(@Query() query: RoundsQueryDto) {
    return this.analytics.rounds(
      query,
      query.status,
      query.limit ?? 50,
      query.offset ?? 0,
    );
  }

  @Get('players')
  players(@Query() query: PlayersQueryDto) {
    return this.analytics.players(query, query.minBets ?? 0, query.limit ?? 50);
  }

  @Get('ledger')
  ledger(@Query() query: DateRangeQueryDto) {
    return this.analytics.ledgerBreakdown(query);
  }

  @Get('integrity')
  integrity() {
    return this.analytics.integrity();
  }
}
