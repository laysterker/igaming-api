import { ApiProperty } from '@nestjs/swagger';

export class AccessTokenResponse {
  @ApiProperty({ description: 'JWT com sub, email e role' })
  accessToken: string;
}
