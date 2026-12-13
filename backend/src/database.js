import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as pgliteDrizzle } from 'drizzle-orm/pglite';
import { drizzle as postgresDrizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './auth-schema.js';

// Both adapters execute the same PostgreSQL SQL. PGlite makes local setup require no service.
export async function openDatabase({ url = process.env.DATABASE_URL, dataDir = process.env.DATA_DIR ?? './data/postgres' } = {}) {
  let client, orm, query, transaction, close;
  if (url) {
    client = new pg.Pool({ connectionString: url });
    orm = postgresDrizzle(client, { schema });
    query = (sql, params = []) => client.query(sql, params);
    transaction = async (fn) => {
      const connection = await client.connect();
      try {
        await connection.query('BEGIN');
        const result = await fn({ query: (sql, params = []) => connection.query(sql, params) });
        await connection.query('COMMIT');
        return result;
      } catch (error) { await connection.query('ROLLBACK'); throw error; }
      finally { connection.release(); }
    };
    close = () => client.end();
  } else {
    if (dataDir !== 'memory://') await mkdir(resolve(dataDir), { recursive: true });
    client = await PGlite.create(dataDir === 'memory://' ? dataDir : resolve(dataDir), { relaxedDurability: false });
    orm = pgliteDrizzle(client, { schema });
    query = (sql, params = []) => client.query(sql, params);
    transaction = (fn) => client.transaction((tx) => fn({ query: (sql, params = []) => tx.query(sql, params) }));
    close = () => client.close();
  }
  const migration = await readFile(new URL('../migrations/001_initial.sql', import.meta.url), 'utf8');
  // Migration marker and schema commit together, so a failed migration can be retried.
  await transaction(async (tx) => {
    await tx.query('CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY, applied_at timestamptz DEFAULT now())');
    const { rows } = await tx.query('SELECT version FROM schema_migrations WHERE version = 1');
    if (!rows.length) {
      // PGlite query accepts one statement; this migration has no procedural SQL.
      for (const statement of migration.split(';').filter((part) => part.trim())) await tx.query(statement);
      await tx.query('INSERT INTO schema_migrations(version) VALUES (1)');
    }
  });
  return { query, transaction, close, orm, engine: url ? 'PostgreSQL' : 'PGlite (embedded PostgreSQL)' };
}
