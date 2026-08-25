import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';

export class FindPlayersQueryDto {
  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return 'INVALID_VALUE'; // Força o erro no @IsBoolean() se o texto for inválido
  })
  @IsBoolean()
  active?: boolean;
}
