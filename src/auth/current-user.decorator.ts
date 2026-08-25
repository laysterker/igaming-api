import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { PlayerRole } from './player-role';

export interface AuthenticatedUser {
  playerId: string;
  email: string;
  role: PlayerRole;
}

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    return ctx.switchToHttp().getRequest<AuthenticatedRequest>().user;
  },
);
