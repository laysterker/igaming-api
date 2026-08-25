import { SetMetadata } from '@nestjs/common';
import { PlayerRole } from './player-role';

export const ROLES_KEY = 'required_roles';

export const Roles = (...roles: PlayerRole[]) => SetMetadata(ROLES_KEY, roles);
