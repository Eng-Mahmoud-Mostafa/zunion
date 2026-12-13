// Read-only snapshot of every public table (rows as PostgreSQL text) plus column,
// constraint and index definitions. The Free plan has no provider backups.
// Usage: node scripts/backup-database.mjs
// Reads DATABASE_URL, else .local/supabase-url.txt (live), else .local/db-url.txt.
// Supabase also needs its root certificate in .local/supabase-ca.crt.
// The output holds password hashes and customer data: keep it private.
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export async function snapshot(client, outDir) {
  mkdirSync(outDir, {recursive: true});
  const save = (name, value) => {
    const text = JSON.stringify(value);
    writeFileSync(path.join(outDir, name), text);
    return createHash('sha256').update(text).digest('hex');
  };
  await client.query('begin transaction isolation level repeatable read read only');
  try {
    const tables = (await client.query("select tablename from pg_tables where schemaname='public' order by tablename")).rows.map((r) => r.tablename);
    const manifest = {createdAt: new Date().toISOString(), tables: {}};
    save('schema.json', {
      columns: (await client.query("select table_name,column_name,ordinal_position,data_type,udt_name,is_nullable,column_default from information_schema.columns where table_schema='public' order by table_name,ordinal_position")).rows,
      constraints: (await client.query("select conrelid::regclass::text as table_name,conname,pg_get_constraintdef(oid) as definition from pg_constraint where connamespace='public'::regnamespace order by 1,2")).rows,
      indexes: (await client.query("select tablename,indexname,indexdef from pg_indexes where schemaname='public' order by 1,2")).rows,
    });
    for (const table of tables) {
      const {rows} = await client.query(`select * from public."${table.replace(/"/g, '""')}"`);
      manifest.tables[table] = {rows: rows.length, sha256: save(`table-${table}.json`, rows)};
    }
    save('manifest.json', manifest);
    return manifest;
  } finally {
    await client.query('rollback');
  }
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const require = createRequire(path.join(root, 'backend/package.json'));
  const {Client} = require('pg');
  const saved = ['.local/supabase-url.txt', '.local/db-url.txt'].map((f) => path.join(root, f)).find((f) => existsSync(f));
  const url = new URL((process.env.DATABASE_URL || readFileSync(saved, 'utf8')).replace(/^\uFEFF/, '').trim());
  const caFile = path.join(root, '.local/supabase-ca.crt');
  const ca = url.hostname.includes('supabase') && existsSync(caFile) ? readFileSync(caFile, 'utf8') : undefined;
  console.log('Backing up', url.hostname);
  for (const key of ['ssl', 'sslmode']) url.searchParams.delete(key);
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  // Identity parsers keep bytea, numeric, dates and timestamps exactly as stored.
  const client = new Client({connectionString: url.toString(), ssl: local ? false : {rejectUnauthorized: true, ...(ca ? {ca} : {})}, types: {getTypeParser: () => (value) => value}});
  await client.connect();
  const out = path.resolve(root, '..', 'zunion-backups', new Date().toISOString().replace(/[:.]/g, '-'));
  try {
    const manifest = await snapshot(client, out);
    for (const [name, info] of Object.entries(manifest.tables)) console.log(String(info.rows).padStart(7), name);
    console.log('Backup written to', out);
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
