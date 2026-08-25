import { Player } from './player.entity';

export interface PlayerResponse {
  id: string;
  email: string;
  name: string;
  active: boolean;
  createdAt: Date;
}

export function toPlayerResponse(player: Player): PlayerResponse {
  return {
    id: player.id,
    email: player.email,
    name: player.name,
    active: player.active,
    createdAt: player.createdAt,
  };
}
