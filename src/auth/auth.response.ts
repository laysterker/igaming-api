import { ApiProperty } from '@nestjs/swagger';

export class AccessTokenResponse {
  @ApiProperty({ description: 'JWT de acesso com sub, email e role' })
  accessToken: string;

  @ApiProperty({
    description: 'Token opaco de renovacao, rotacionado a cada uso',
  })
  refreshToken: string;
}
