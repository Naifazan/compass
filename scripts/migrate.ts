import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { createPool } from '../src/db/index.ts';
import { ensureCatalogSeeded } from '../src/db/repository.ts';

/**
 * Prepares a database for a fresh deployment:
 *   1. applies db/schema.sql (CREATE TABLE IF NOT EXISTS)
 *   2. seeds the grant catalog via the app's own seeder (insert ... on conflict do nothing)
 *
 * Safe to run on every boot: both steps are idempotent.
 */
async function main(): Promise<void> {
  const schemaPath = path.resolve(process.cwd(), 'db', 'schema.sql');
  if (!fs.existsSync(schemaPath)) {
    throw new Error(`Schema file not found: ${schemaPath}`);
  }

  const pool = createPool();
  const target = `${process.env.SQL_HOST || 'localhost'}/${process.env.SQL_DB_NAME || ''}`;
  console.log(`[migrate] Applying schema to ${target}`);
  await pool.query(fs.readFileSync(schemaPath, 'utf8'));

  console.log('[migrate] Seeding grant catalog');
  await ensureCatalogSeeded();

  const { rows } = await pool.query<{ kind: string; count: number }>(
    'select kind, count(*)::int as count from grant_catalog group by kind order by kind'
  );
  const summary = rows.map((r) => `${r.kind}=${r.count}`).join(', ') || 'empty';
  console.log(`[migrate] Catalog ready: ${summary}`);
  console.log('[migrate] Database is ready.');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[migrate] Failed:', err);
    process.exit(1);
  });
