import { Collection } from '@mikro-orm/core';
import { randomUUID } from 'node:crypto';
import type { Wallet } from '../wallet/wallet.entity';
import type { Bet } from '../game/bet.entity';

export class Player {
  id: string = randomUUID();
  email!: string;
  passwordHash!: string;
  name!: string;
  active: boolean = true;
  createdAt: Date = new Date();
  wallet?: Wallet;
  bets = new Collection<Bet>(this);
}
