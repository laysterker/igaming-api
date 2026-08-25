import 'dotenv/config';
import { defineConfig } from '@mikro-orm/postgresql';
import { Migrator } from '@mikro-orm/migrations';
import { ENTITIES } from './orm/entities';

export default defineConfig({
  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT ?? 5432),
  dbName: process.env.POSTGRES_DB ?? 'igaming',
  user: process.env.POSTGRES_USER ?? 'igaminguser',
  password: process.env.POSTGRES_PASSWORD ?? '',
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
