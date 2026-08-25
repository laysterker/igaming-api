import { randomUUID } from 'node:crypto';
import type { Player } from '../players/player.entity';

export class RefreshToken {
  id: string = randomUUID();
  player!: Player;
  tokenHash!: string;
  expiresAt!: Date;
  createdAt: Date = new Date();
  revokedAt?: Date;
  replacedByTokenId?: string;

  get active(): boolean {
    return !this.revokedAt && this.expiresAt.getTime() > Date.now();
  }

  revoke(replacedByTokenId?: string): void {
    if (this.revokedAt) {
      return;
    }

    this.revokedAt = new Date();
    this.replacedByTokenId = replacedByTokenId;
  }
}
