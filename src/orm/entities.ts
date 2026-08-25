import { defineEntity } from '@mikro-orm/core';
import { Player } from '../players/player.entity';
import { Wallet } from '../wallet/wallet.entity';
import { LedgerEntry, LedgerEntryType } from '../wallet/ledger-entry.entity';
import { GameRound, RoundStatus } from '../game/game-round.entity';
import { Bet, BetStatus } from '../game/bet.entity';
import { LeaderboardEntry } from '../leaderboard/leaderboard-entry.entity';
import { ProcessedEvent } from '../leaderboard/processed-event.entity';
import { PlayerRole } from '../auth/player-role';
import { RefreshToken } from '../auth/refresh-token.entity';
import { OutboxMessage } from '../events/outbox-message.entity';

export const PlayerSchema = defineEntity({
  class: Player,
  tableName: 'players',
  properties: (p) => ({
    id: p.uuid().primary(),
    email: p.string().length(320).unique(),
    passwordHash: p.string().hidden(),
    name: p.string().length(120),
    active: p.boolean().default(true),
    role: p.enum(() => PlayerRole).default(PlayerRole.PLAYER),
    createdAt: p.datetime(),
    wallet: p.oneToOne(Wallet).mappedBy('player').nullable(),
    bets: p.oneToMany(Bet).mappedBy('player'),
  }),
});

export const RefreshTokenSchema = defineEntity({
  class: RefreshToken,
  tableName: 'refresh_tokens',
  properties: (p) => ({
    id: p.uuid().primary(),
    player: p.manyToOne(Player).fieldName('player_id').index(),
    tokenHash: p.string().length(64).unique().hidden(),
    expiresAt: p.datetime(),
    createdAt: p.datetime(),
    revokedAt: p.datetime().nullable(),
    replacedByTokenId: p.uuid().nullable(),
  }),
});

export const WalletSchema = defineEntity({
  class: Wallet,
  tableName: 'wallets',
  properties: (p) => ({
    id: p.uuid().primary(),
    player: p
      .oneToOne(Player)
      .owner()
      .inversedBy('wallet')
      .unique()
      .fieldName('player_id'),
    balance: p.integer().default(0),
    createdAt: p.datetime(),
    updatedAt: p.datetime().onUpdate(() => new Date()),
    entries: p.oneToMany(LedgerEntry).mappedBy('wallet'),
  }),
});

export const LedgerEntrySchema = defineEntity({
  class: LedgerEntry,
  tableName: 'ledger_entries',
  indexes: [
    {
      name: 'ledger_entries_wallet_created_at_id_index',
      properties: ['wallet', 'createdAt', 'id'],
    },
  ],
  properties: (p) => ({
    id: p.uuid().primary(),
    wallet: p.manyToOne(Wallet).fieldName('wallet_id').index(),
    amount: p.integer(),
    type: p.enum(() => LedgerEntryType),
    balanceAfter: p.integer(),
    referenceId: p.uuid().nullable(),
    idempotencyKey: p.string().length(128).nullable().unique(),
    createdAt: p.datetime(),
  }),
});

export const GameRoundSchema = defineEntity({
  class: GameRound,
  tableName: 'game_rounds',
  properties: (p) => ({
    id: p.uuid().primary(),
    status: p.enum(() => RoundStatus).default(RoundStatus.OPEN),
    payoutMultiplierBps: p.integer(),
    winningSelection: p.string().length(64).nullable(),
    openedAt: p.datetime(),
    closedAt: p.datetime().nullable(),
    settledAt: p.datetime().nullable(),
    bets: p.oneToMany(Bet).mappedBy('round'),
  }),
});

export const BetSchema = defineEntity({
  class: Bet,
  tableName: 'bets',
  properties: (p) => ({
    id: p.uuid().primary(),
    round: p.manyToOne(GameRound).fieldName('round_id').index(),
    player: p.manyToOne(Player).fieldName('player_id').index(),
    amount: p.integer(),
    selection: p.string().length(64),
    status: p.enum(() => BetStatus).default(BetStatus.PENDING),
    payout: p.integer().default(0),
    createdAt: p.datetime(),
  }),
});

export const LeaderboardEntrySchema = defineEntity({
  class: LeaderboardEntry,
  tableName: 'leaderboard_entries',
  properties: (p) => ({
    playerId: p.uuid().primary(),
    playerName: p.string().length(120),
    totalWon: p.integer().default(0),
    totalWagered: p.integer().default(0),
    betsPlaced: p.integer().default(0),
    updatedAt: p.datetime().onUpdate(() => new Date()),
  }),
});

export const OutboxMessageSchema = defineEntity({
  class: OutboxMessage,
  tableName: 'outbox_messages',
  indexes: [
    {
      name: 'outbox_messages_unpublished_index',
      properties: ['publishedAt', 'createdAt'],
    },
  ],
  properties: (p) => ({
    id: p.uuid().primary(),
    eventId: p.string().length(200).unique(),
    type: p.string().length(64),
    payload: p.json<Record<string, unknown>>(),
    createdAt: p.datetime(),
    publishedAt: p.datetime().nullable(),
    attempts: p.integer().default(0),
    lastError: p.string().length(500).nullable(),
  }),
});

export const ProcessedEventSchema = defineEntity({
  class: ProcessedEvent,
  tableName: 'processed_events',
  properties: (p) => ({
    eventId: p.string().length(200).primary(),
    eventType: p.string().length(64),
    processedAt: p.datetime(),
  }),
});

export const ENTITIES = [
  PlayerSchema,
  RefreshTokenSchema,
  WalletSchema,
  LedgerEntrySchema,
  GameRoundSchema,
  BetSchema,
  LeaderboardEntrySchema,
  ProcessedEventSchema,
  OutboxMessageSchema,
];
