import { ApiProperty } from '@nestjs/swagger';
import { Player } from './player.entity';
import { PlayerRole } from '../auth/player-role';

export class PlayerResponse {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'email' })
  email: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  active: boolean;

  @ApiProperty({ enum: PlayerRole, enumName: 'PlayerRole' })
  role: PlayerRole;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;
}

export function toPlayerResponse(player: Player): PlayerResponse {
  return {
    id: player.id,
    email: player.email,
    name: player.name,
    active: player.active,
    role: player.role,
    createdAt: player.createdAt,
  };
}
