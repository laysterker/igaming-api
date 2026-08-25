import 'dotenv/config';
import { defineConfig } from '@mikro-orm/postgresql';
import { Migrator } from '@mikro-orm/migrations';
import { ENTITIES } from './orm/entities';

const databaseUrl = process.env.DATABASE_URL;
const useSsl = process.env.DB_SSL === 'true';
const verifyServerCertificate =
  process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false';

const connection = databaseUrl
  ? { clientUrl: databaseUrl }
  : {
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT ?? 5432),
      dbName: process.env.POSTGRES_DB ?? 'igaming',
      user: process.env.POSTGRES_USER ?? 'igaminguser',
      password: process.env.POSTGRES_PASSWORD ?? '',
    };

export default defineConfig({
  ...connection,
  driverOptions: useSsl
    ? { connection: { ssl: { rejectUnauthorized: verifyServerCertificate } } }
    : {},
  entities: ENTITIES,
  extensions: [Migrator],
  migrations: {
    path: './dist/migrations',
    pathTs: './src/migrations',
    tableName: 'mikro_orm_migrations',
    transactional: true,
    disableForeignKeys: false,
    emit: 'ts',
  },
  debug: process.env.NODE_ENV !== 'production',
  forceUtcTimezone: true,
});
