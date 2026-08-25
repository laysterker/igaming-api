import 'dotenv/config';
import { MikroORM } from '@mikro-orm/postgresql';
import config from '../mikro-orm.config';

async function run() {
  const orm = await MikroORM.init(config);

  try {
    const executed = await orm.migrator.up();

    if (executed.length === 0) {
      console.log('No pending migrations');
    } else {
      for (const migration of executed) {
        console.log(`Applied ${migration.name}`);
      }
    }
  } finally {
    await orm.close(true);
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
