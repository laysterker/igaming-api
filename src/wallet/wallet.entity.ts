import { Collection } from '@mikro-orm/core';
import { randomUUID } from 'node:crypto';
import type { Player } from '../players/player.entity';
import type { LedgerEntry } from './ledger-entry.entity';

export class Wallet {
  id: string = randomUUID();
  player!: Player;
  balance: number = 0;
  createdAt: Date = new Date();
  updatedAt: Date = new Date();
  entries = new Collection<LedgerEntry>(this);
}
