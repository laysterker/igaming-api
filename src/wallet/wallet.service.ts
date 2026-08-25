import { Injectable } from '@nestjs/common';
import { EntityManager, LockMode } from '@mikro-orm/postgresql';
import {
  DomainNotFoundError,
  InsufficientFundsError,
} from '../common/domain/domain-error';
import { LedgerEntry, LedgerEntryType } from './ledger-entry.entity';
import { Wallet } from './wallet.entity';

export interface LedgerOptions {
  referenceId?: string;
  idempotencyKey?: string;
}

@Injectable()
export class WalletService {
  constructor(private readonly em: EntityManager) {}

  async getByPlayerId(playerId: string): Promise<Wallet> {
    const wallet = await this.em.findOne(Wallet, { player: playerId });

    if (!wallet) {
      throw new DomainNotFoundError('Wallet', playerId);
    }

    return wallet;
  }

  async listEntries(
    playerId: string,
    limit: number,
    offset: number,
  ): Promise<[LedgerEntry[], number]> {
    const wallet = await this.getByPlayerId(playerId);

    return this.em.findAndCount(
      LedgerEntry,
      { wallet: wallet.id },
      { orderBy: { createdAt: 'DESC' }, limit, offset },
    );
  }

  async deposit(
    playerId: string,
    amount: number,
    options: LedgerOptions = {},
  ): Promise<LedgerEntry> {
    return this.em.transactional((em) =>
      this.applyEntry(em, playerId, amount, LedgerEntryType.DEPOSIT, options),
    );
  }

  async credit(
    em: EntityManager,
    playerId: string,
    amount: number,
    type: LedgerEntryType,
    options: LedgerOptions = {},
  ): Promise<LedgerEntry> {
    return this.applyEntry(em, playerId, Math.abs(amount), type, options);
  }

  async debit(
    em: EntityManager,
    playerId: string,
    amount: number,
    type: LedgerEntryType,
    options: LedgerOptions = {},
  ): Promise<LedgerEntry> {
    return this.applyEntry(em, playerId, -Math.abs(amount), type, options);
  }

  private async applyEntry(
    em: EntityManager,
    playerId: string,
    signedAmount: number,
    type: LedgerEntryType,
    options: LedgerOptions,
  ): Promise<LedgerEntry> {
    const wallet = await em.findOne(
      Wallet,
      { player: playerId },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    );

    if (!wallet) {
      throw new DomainNotFoundError('Wallet', playerId);
    }

    if (options.idempotencyKey) {
      const replayed = await em.findOne(LedgerEntry, {
        idempotencyKey: options.idempotencyKey,
      });

      if (replayed) {
        return replayed;
      }
    }

    const nextBalance = wallet.balance + signedAmount;

    if (nextBalance < 0) {
      throw new InsufficientFundsError(Math.abs(signedAmount), wallet.balance);
    }

    wallet.balance = nextBalance;

    const entry = new LedgerEntry();
    entry.wallet = wallet;
    entry.amount = signedAmount;
    entry.type = type;
    entry.balanceAfter = nextBalance;
    entry.referenceId = options.referenceId;
    entry.idempotencyKey = options.idempotencyKey;

    em.persist(entry);
    await em.flush();

    return entry;
  }
}
