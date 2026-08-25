import { randomUUID } from 'node:crypto';
import type { Wallet } from './wallet.entity';

export enum LedgerEntryType {
  DEPOSIT = 'DEPOSIT',
  BET_PLACED = 'BET_PLACED',
  BET_WON = 'BET_WON',
  REFUND = 'REFUND',
  ADJUSTMENT = 'ADJUSTMENT',
}

export class LedgerEntry {
  id: string = randomUUID();
  wallet!: Wallet;
  amount!: number;
  type!: LedgerEntryType;
  balanceAfter!: number;
  referenceId?: string;
  idempotencyKey?: string;
  createdAt: Date = new Date();
}
