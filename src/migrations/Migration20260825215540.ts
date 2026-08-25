import { Migration } from '@mikro-orm/migrations';

export class Migration20260825215540 extends Migration {
  override name = 'Migration20260825215540';

  override up(): void | Promise<void> {
    this.addSql(
      `create table "refresh_tokens" ("id" uuid not null, "player_id" uuid not null, "token_hash" varchar(64) not null, "expires_at" timestamptz not null, "created_at" timestamptz not null, "revoked_at" timestamptz null, "replaced_by_token_id" uuid null, primary key ("id"));`,
    );
    this.addSql(
      `create index "refresh_tokens_player_id_index" on "refresh_tokens" ("player_id");`,
    );
    this.addSql(
      `alter table "refresh_tokens" add constraint "refresh_tokens_token_hash_unique" unique ("token_hash");`,
    );

    this.addSql(
      `alter table "refresh_tokens" add constraint "refresh_tokens_player_id_foreign" foreign key ("player_id") references "players" ("id");`,
    );
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "refresh_tokens" cascade;`);
  }
}
