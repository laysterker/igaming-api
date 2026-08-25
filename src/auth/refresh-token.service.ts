import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EntityManager } from '@mikro-orm/postgresql';
import { createHash, randomBytes } from 'node:crypto';
import { Player } from '../players/player.entity';
import { RefreshToken } from './refresh-token.entity';

const TOKEN_BYTES = 48;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function hashRefreshToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

@Injectable()
export class RefreshTokenService {
  private readonly logger = new Logger(RefreshTokenService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly config: ConfigService,
  ) {}

  issue(player: Player, em: EntityManager = this.em): string {
    return this.create(player, em).raw;
  }

  async rotate(raw: string): Promise<{ player: Player; refreshToken: string }> {
    const outcome = await this.em.transactional(async (em) => {
      const current = await em.findOne(
        RefreshToken,
        { tokenHash: hashRefreshToken(raw) },
        { populate: ['player'] },
      );

      if (!current) {
        return { kind: 'invalid' } as const;
      }

      if (current.revokedAt) {
        return { kind: 'reused', playerId: current.player.id } as const;
      }

      if (!current.active || !current.player.active) {
        return { kind: 'invalid' } as const;
      }

      const next = this.create(current.player, em);

      current.revoke(next.token.id);

      return {
        kind: 'ok',
        player: current.player,
        refreshToken: next.raw,
      } as const;
    });

    if (outcome.kind === 'reused') {
      await this.revokeFamily(outcome.playerId);
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (outcome.kind === 'invalid') {
      throw new UnauthorizedException('Invalid refresh token');
    }

    return { player: outcome.player, refreshToken: outcome.refreshToken };
  }

  async revoke(raw: string): Promise<void> {
    const token = await this.em.findOne(RefreshToken, {
      tokenHash: hashRefreshToken(raw),
    });

    if (!token) {
      return;
    }

    token.revoke();

    await this.em.flush();
  }

  private create(
    player: Player,
    em: EntityManager,
  ): { raw: string; token: RefreshToken } {
    const raw = randomBytes(TOKEN_BYTES).toString('base64url');
    const days = this.config.get<number>('REFRESH_TOKEN_DAYS', 30);

    const token = new RefreshToken();
    token.player = player;
    token.tokenHash = hashRefreshToken(raw);
    token.expiresAt = new Date(Date.now() + days * MS_PER_DAY);

    em.persist(token);

    return { raw, token };
  }

  private async revokeFamily(playerId: string): Promise<void> {
    await this.em.transactional(async (em) => {
      const active = await em.find(RefreshToken, {
        player: playerId,
        revokedAt: null,
      });

      for (const token of active) {
        token.revoke();
      }

      this.logger.warn(
        `Refresh token reuse detected for player ${playerId}; ` +
          `revoking ${active.length} active token(s)`,
      );
    });
  }
}
