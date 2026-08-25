import { Migration } from '@mikro-orm/migrations';

export class Migration20260825220858 extends Migration {
  override name = 'Migration20260825220858';

  override up(): void | Promise<void> {
    this.addSql(
      `create table "outbox_messages" ("id" uuid not null, "event_id" varchar(200) not null, "type" varchar(64) not null, "payload" jsonb not null, "created_at" timestamptz not null, "published_at" timestamptz null, "attempts" int not null default 0, "last_error" varchar(500) null, primary key ("id"));`,
    );
    this.addSql(
      `alter table "outbox_messages" add constraint "outbox_messages_event_id_unique" unique ("event_id");`,
    );
    this.addSql(
      `create index "outbox_messages_unpublished_index" on "outbox_messages" ("published_at", "created_at");`,
    );
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "outbox_messages" cascade;`);
  }
}
