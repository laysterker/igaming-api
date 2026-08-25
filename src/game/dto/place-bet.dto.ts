import {
  IsInt,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  MinLength,
} from 'class-validator';

export class PlaceBetDto {
  @IsInt()
  @IsPositive()
  @Max(1_000_000_000)
  amount: number;

  @IsString()
  @MinLength(1)
  @MaxLength(64)
  selection: string;
}
