import { IsString, MaxLength, MinLength } from 'class-validator';

export class SettleRoundDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  winningSelection: string;
}
