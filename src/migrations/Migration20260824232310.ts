import { Migration } from '@mikro-orm/migrations';

export class Migration20260824232310 extends Migration {
  override name = 'Migration20260824232310';

  override up(): void | Promise<void> {
    this.addSql(
      `create table "game_rounds" ("id" uuid not null, "status" text not null default 'OPEN', "payout_multiplier_bps" int not null, "winning_selection" varchar(64) null, "opened_at" timestamptz not null, "closed_at" timestamptz null, "settled_at" timestamptz null, primary key ("id"));`,
    );
    this.addSql(
      `alter table "game_rounds" add constraint "game_rounds_status_check" check ("status" in ('OPEN', 'CLOSED', 'SETTLED'));`,
    );

    this.addSql(
      `create table "leaderboard_entries" ("player_id" uuid not null, "player_name" varchar(120) not null, "total_won" int not null default 0, "total_wagered" int not null default 0, "bets_placed" int not null default 0, "updated_at" timestamptz not null, primary key ("player_id"));`,
    );

    this.addSql(
      `create table "players" ("id" uuid not null, "email" varchar(320) not null, "password_hash" varchar(255) not null, "name" varchar(120) not null, "active" boolean not null default true, "created_at" timestamptz not null, primary key ("id"));`,
    );
    this.addSql(
      `alter table "players" add constraint "players_email_unique" unique ("email");`,
    );

    this.addSql(
      `create table "bets" ("id" uuid not null, "round_id" uuid not null, "player_id" uuid not null, "amount" int not null, "selection" varchar(64) not null, "status" text not null default 'PENDING', "payout" int not null default 0, "created_at" timestamptz not null, primary key ("id"));`,
    );
    this.addSql(`create index "bets_round_id_index" on "bets" ("round_id");`);
    this.addSql(`create index "bets_player_id_index" on "bets" ("player_id");`);
    this.addSql(
      `alter table "bets" add constraint "bets_status_check" check ("status" in ('PENDING', 'WON', 'LOST'));`,
    );

    this.addSql(
      `create table "processed_events" ("event_id" varchar(200) not null, "event_type" varchar(64) not null, "processed_at" timestamptz not null, primary key ("event_id"));`,
    );

    this.addSql(
      `create table "wallets" ("id" uuid not null, "player_id" uuid not null, "balance" int not null default 0, "created_at" timestamptz not null, "updated_at" timestamptz not null, primary key ("id"));`,
    );
    this.addSql(
      `alter table "wallets" add constraint "wallets_player_id_unique" unique ("player_id");`,
    );

    this.addSql(
      `create table "ledger_entries" ("id" uuid not null, "wallet_id" uuid not null, "amount" int not null, "type" text not null, "balance_after" int not null, "reference_id" uuid null, "idempotency_key" varchar(128) null, "created_at" timestamptz not null, primary key ("id"));`,
    );
    this.addSql(
      `create index "ledger_entries_wallet_id_index" on "ledger_entries" ("wallet_id");`,
    );
    this.addSql(
      `alter table "ledger_entries" add constraint "ledger_entries_idempotency_key_unique" unique ("idempotency_key");`,
    );
    this.addSql(
      `alter table "ledger_entries" add constraint "ledger_entries_type_check" check ("type" in ('DEPOSIT', 'BET_PLACED', 'BET_WON', 'REFUND', 'ADJUSTMENT'));`,
    );

    this.addSql(
      `alter table "bets" add constraint "bets_round_id_foreign" foreign key ("round_id") references "game_rounds" ("id");`,
    );
    this.addSql(
      `alter table "bets" add constraint "bets_player_id_foreign" foreign key ("player_id") references "players" ("id");`,
    );

    this.addSql(
      `alter table "wallets" add constraint "wallets_player_id_foreign" foreign key ("player_id") references "players" ("id");`,
    );

    this.addSql(
      `alter table "ledger_entries" add constraint "ledger_entries_wallet_id_foreign" foreign key ("wallet_id") references "wallets" ("id");`,
    );
  }
}
