import { IsInt, IsPositive, Max } from 'class-validator';

export class DepositDto {
  @IsInt()
  @IsPositive()
  @Max(1_000_000_000)
  amount: number;
}
