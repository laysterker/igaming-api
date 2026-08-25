import { IsInt, Max, Min } from 'class-validator';

export class CreateRoundDto {
  @IsInt()
  @Min(10_000)
  @Max(1_000_000)
  payoutMultiplierBps: number;
}
