import { Type } from 'class-transformer';
import { IsDate, IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { RoundStatus } from '../../game/game-round.entity';

export enum TimeBucket {
  HOUR = 'hour',
  DAY = 'day',
  WEEK = 'week',
}

export class DateRangeQueryDto {
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;
}

export class TimeseriesQueryDto extends DateRangeQueryDto {
  @IsOptional()
  @IsEnum(TimeBucket)
  bucket?: TimeBucket = TimeBucket.DAY;
}

export class RoundsQueryDto extends DateRangeQueryDto {
  @IsOptional()
  @IsEnum(RoundStatus)
  status?: RoundStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number = 50;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number = 0;
}

export class PlayersQueryDto extends DateRangeQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minBets?: number = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number = 50;
}
