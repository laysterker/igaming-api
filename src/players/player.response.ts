import { Player } from './player.entity';
import type { PlayerRole } from '../auth/player-role';

export interface PlayerResponse {
  id: string;
  email: string;
  name: string;
  active: boolean;
  role: PlayerRole;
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
