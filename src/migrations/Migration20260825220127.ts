import { Migration } from '@mikro-orm/migrations';

export class Migration20260825220127 extends Migration {
  override name = 'Migration20260825220127';

  override up(): void | Promise<void> {
    this.addSql(
      `create index "ledger_entries_wallet_created_at_id_index" on "ledger_entries" ("wallet_id", "created_at", "id");`,
    );
  }

  override down(): void | Promise<void> {
    this.addSql(`drop index "ledger_entries_wallet_created_at_id_index";`);
  }
}
