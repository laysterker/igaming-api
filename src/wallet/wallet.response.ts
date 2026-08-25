import { LedgerEntry } from './ledger-entry.entity';
import { Wallet } from './wallet.entity';

export function toWalletResponse(wallet: Wallet) {
  return {
    id: wallet.id,
    balance: wallet.balance,
    updatedAt: wallet.updatedAt,
  };
}

export function toLedgerEntryResponse(entry: LedgerEntry) {
  return {
    id: entry.id,
    amount: entry.amount,
    type: entry.type,
    balanceAfter: entry.balanceAfter,
    referenceId: entry.referenceId ?? null,
    createdAt: entry.createdAt,
  };
}
