import { Migration } from '@mikro-orm/migrations';

export class Migration20260825023827_AddPlayerRole extends Migration {
  override name = 'Migration20260825023827_AddPlayerRole';

  override up(): void | Promise<void> {
    this.addSql(
      `alter table "players" add "role" text not null default 'PLAYER';`,
    );
    this.addSql(
      `alter table "players" add constraint "players_role_check" check ("role" in ('PLAYER', 'OPERATOR'));`,
    );
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "players" drop constraint "players_role_check";`);
    this.addSql(`alter table "players" drop column "role";`);
  }
}
