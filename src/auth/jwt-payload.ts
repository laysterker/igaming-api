import { PlayerRole } from './player-role';

export interface JwtPayload {
  sub: string;
  email: string;
  role: PlayerRole;
}
