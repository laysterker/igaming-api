import { ApiProperty } from '@nestjs/swagger';
import { LedgerEntry, LedgerEntryType } from './ledger-entry.entity';
import { Wallet } from './wallet.entity';

export class WalletResponse {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ description: 'Saldo em fichas, inteiro na menor unidade' })
  balance: number;

  @ApiProperty({ format: 'date-time' })
  updatedAt: Date;
}

export class LedgerEntryResponse {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ description: 'Positivo credita, negativo debita' })
  amount: number;

  @ApiProperty({ enum: LedgerEntryType, enumName: 'LedgerEntryType' })
  type: LedgerEntryType;

  @ApiProperty()
  balanceAfter: number;

  @ApiProperty({ type: String, nullable: true, format: 'uuid' })
  referenceId: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;
}

export class LedgerPageResponse {
  @ApiProperty()
  total: number;

  @ApiProperty()
  limit: number;

  @ApiProperty()
  offset: number;

  @ApiProperty({ type: [LedgerEntryResponse] })
  items: LedgerEntryResponse[];
}

export function toWalletResponse(wallet: Wallet): WalletResponse {
  return {
    id: wallet.id,
    balance: wallet.balance,
    updatedAt: wallet.updatedAt,
  };
}

export function toLedgerEntryResponse(entry: LedgerEntry): LedgerEntryResponse {
  return {
    id: entry.id,
    amount: entry.amount,
    type: entry.type,
    balanceAfter: entry.balanceAfter,
    referenceId: entry.referenceId ?? null,
    createdAt: entry.createdAt,
  };
}
