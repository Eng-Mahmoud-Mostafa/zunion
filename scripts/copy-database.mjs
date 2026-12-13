// Copies every object and row in the public schema from one PostgreSQL database
// into an empty one, then compares them. The source is only ever read.
// Usage: node scripts/copy-database.mjs [--replace]
//   source: .local/db-url.txt      target: .local/supabase-url.txt
// --replace first drops the public tables/functions/types of the TARGET.
import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const q = (name) => '"' + String(name).replace(/"/g, '""') + '"';
const rows = async (db, sql, params) => (await db.query(sql, params)).rows;
// Identical session settings make the text form of every value comparable.
const SESSION = ["set local timezone='UTC'", "set local datestyle='ISO, MDY'", "set local extra_float_digits=3", "set local bytea_output='hex'", 'set local search_path=public'];
const NOT_EXTENSION = (oid) => `not exists (select 1 from pg_depend d where d.objid=${oid} and d.deptype='e')`;
const bool = (v) => v === true || v === 't';

export async function describe(db) {
  const enums = await rows(db, `select t.typname as name, e.enumlabel as label from pg_type t join pg_enum e on e.enumtypid=t.oid
    where t.typnamespace='public'::regnamespace and ${NOT_EXTENSION('t.oid')} order by t.typname, e.enumsortorder`);
  const sequences = await rows(db, `select sequencename as name, data_type::text as type, start_value::text as start, min_value::text as min,
    max_value::text as max, increment_by::text as step, cycle, last_value::text as last from pg_sequences where schemaname='public' order by 1`);
  const owned = await rows(db, `select s.relname as name, t.relname as table_name, a.attname as column_name, d.deptype::text as deptype
    from pg_class s join pg_depend d on d.objid=s.oid and d.deptype in ('a','i') join pg_class t on t.oid=d.refobjid
    join pg_attribute a on a.attrelid=t.oid and a.attnum=d.refobjsubid where s.relkind='S' and s.relnamespace='public'::regnamespace order by 1`);
  const functions = await rows(db, `select p.proname as name, pg_get_function_identity_arguments(p.oid) as args, pg_get_functiondef(p.oid) as definition
    from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind in ('f','p') and ${NOT_EXTENSION('p.oid')} order by 1,2`);
  const tables = await rows(db, `select c.relname as name, c.relkind::text as kind, c.relrowsecurity as rls from pg_class c
    where c.relnamespace='public'::regnamespace and c.relkind in ('r','p','v','m','f') and ${NOT_EXTENSION('c.oid')} order by 1`);
  const columns = await rows(db, `select c.relname as table_name, a.attname as name, format_type(a.atttypid,a.atttypmod) as type, a.attnotnull as not_null,
    a.attidentity::text as identity, a.attgenerated::text as generated, pg_get_expr(d.adbin,d.adrelid) as expression
    from pg_attribute a join pg_class c on c.oid=a.attrelid left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
    where c.relnamespace='public'::regnamespace and c.relkind='r' and a.attnum>0 and not a.attisdropped order by c.relname, a.attnum`);
  const constraints = await rows(db, `select c.relname as table_name, k.conname as name, k.contype::text as type, pg_get_constraintdef(k.oid) as definition
    from pg_constraint k join pg_class c on c.oid=k.conrelid where k.connamespace='public'::regnamespace and k.contype in ('p','u','c','x','f') order by 1,2`);
  const indexes = await rows(db, `select i.relname as name, pg_get_indexdef(i.oid) as definition from pg_index x join pg_class i on i.oid=x.indexrelid
    where i.relnamespace='public'::regnamespace and not exists (select 1 from pg_constraint k where k.conindid=i.oid and k.contype in ('p','u','x')) order by 1`);
  const triggers = await rows(db, `select c.relname as table_name, t.tgname as name, pg_get_triggerdef(t.oid) as definition from pg_trigger t
    join pg_class c on c.oid=t.tgrelid where c.relnamespace='public'::regnamespace and not t.tgisinternal order by 1,2`);
  const policies = await rows(db, `select tablename, policyname from pg_policies where schemaname='public' order by 1,2`);
  return {enums, sequences, owned, functions, tables, columns, constraints, indexes, triggers, policies};
}

async function readRows(db, schema) {
  const data = {};
  for (const table of schema.tables) data[table.name] = await rows(db, `select * from public.${q(table.name)}`);
  return data;
}

async function inTransaction(db, begin, work) {
  await db.query(begin);
  try {
    for (const statement of SESSION) await db.query(statement);
    const result = await work();
    await db.query('commit');
    return result;
  } catch (error) {
    await db.query('rollback');
    throw error;
  }
}

async function drop(db) {
  const s = await describe(db);
  for (const t of s.tables) await db.query(`drop ${t.kind === 'v' ? 'view' : 'table'} if exists public.${q(t.name)} cascade`);
  for (const f of s.functions) await db.query(`drop routine if exists public.${q(f.name)}(${f.args}) cascade`);
  for (const seq of s.sequences) await db.query(`drop sequence if exists public.${q(seq.name)} cascade`);
  for (const name of new Set(s.enums.map((e) => e.name))) await db.query(`drop type if exists public.${q(name)} cascade`);
}

export async function copyDatabase(source, target, {replace = false, log = () => {}} = {}) {
  const {schema, data} = await inTransaction(source, 'begin transaction isolation level repeatable read read only', async () => {
    const schema = await describe(source);
    return {schema, data: await readRows(source, schema)};
  });
  const unsupported = [...schema.tables.filter((t) => t.kind !== 'r').map((t) => `${t.kind}:${t.name}`), ...schema.policies.map((p) => `policy:${p.policyname}`)];
  if (unsupported.length) throw new Error('Objects this copy does not handle: ' + unsupported.join(', '));

  await inTransaction(target, 'begin', async () => {
    if (replace) await drop(target);
    const existing = (await describe(target)).tables;
    if (existing.length) throw new Error(`Target is not empty (${existing.length} tables). Re-run with --replace to overwrite it.`);
    await target.query('create extension if not exists pgcrypto');
    await target.query('set local check_function_bodies=off');
    await target.query('set local search_path=public, extensions');

    for (const name of new Set(schema.enums.map((e) => e.name))) {
      const labels = schema.enums.filter((e) => e.name === name).map((e) => `'${e.label.replace(/'/g, "''")}'`);
      await target.query(`create type public.${q(name)} as enum (${labels.join(',')})`);
    }
    const identity = new Set(schema.owned.filter((o) => o.deptype === 'i').map((o) => o.name));
    for (const s of schema.sequences.filter((s) => !identity.has(s.name))) {
      await target.query(`create sequence public.${q(s.name)} as ${s.type} increment by ${s.step} minvalue ${s.min} maxvalue ${s.max} start with ${s.start}${bool(s.cycle) ? ' cycle' : ''}`);
    }
    // Functions come first: column defaults may call them. Bodies are not checked yet.
    for (const f of schema.functions) await target.query(f.definition);
    for (const table of schema.tables) {
      const columns = schema.columns.filter((c) => c.table_name === table.name).map((c) => {
        let text = `${q(c.name)} ${c.type}`;
        if (c.identity) text += ` generated ${c.identity === 'a' ? 'always' : 'by default'} as identity`;
        else if (c.generated) text += ` generated always as (${c.expression}) stored`;
        else if (c.expression !== null) text += ` default ${c.expression}`;
        return text + (bool(c.not_null) ? ' not null' : '');
      });
      await target.query(`create table public.${q(table.name)} (${columns.join(', ')})`);
    }
    for (const table of schema.tables) {
      const columns = schema.columns.filter((c) => c.table_name === table.name && !c.generated);
      const names = columns.map((c) => q(c.name)).join(',');
      const override = columns.some((c) => c.identity === 'a') ? ' overriding system value' : '';
      const all = data[table.name];
      for (let at = 0; at < all.length; at += 25) {
        const params = [];
        const tuples = all.slice(at, at + 25).map((row) => '(' + columns.map((c) => { params.push(row[c.name]); return `$${params.length}::${c.type}`; }).join(',') + ')');
        await target.query(`insert into public.${q(table.name)} (${names})${override} values ${tuples.join(',')}`, params);
      }
      log(`copied ${String(all.length).padStart(6)} ${table.name}`);
    }
    for (const type of ['p', 'u', 'x', 'c', 'f']) {
      for (const k of schema.constraints.filter((k) => k.type === type)) await target.query(`alter table public.${q(k.table_name)} add constraint ${q(k.name)} ${k.definition}`);
    }
    for (const index of schema.indexes) await target.query(index.definition);
    for (const o of schema.owned.filter((o) => o.deptype === 'a')) await target.query(`alter sequence public.${q(o.name)} owned by public.${q(o.table_name)}.${q(o.column_name)}`);
    for (const s of schema.sequences) if (s.last !== null) await target.query('select setval($1::regclass, $2::bigint, true)', [`public.${q(s.name)}`, s.last]);
    // Triggers last, so loading rows cannot rewrite timestamps or add snapshots.
    for (const t of schema.triggers) await target.query(t.definition);

    // Supabase grants its browser roles access by default; this app never uses them.
    for (const table of schema.tables) await target.query(`alter table public.${q(table.name)} enable row level security`);
    for (const role of (await rows(target, "select rolname from pg_roles where rolname in ('anon','authenticated')")).map((r) => r.rolname)) {
      for (const kind of ['tables', 'sequences', 'functions']) {
        await target.query(`revoke all on all ${kind} in schema public from ${q(role)}`);
        await target.query(`alter default privileges in schema public revoke all on ${kind} from ${q(role)}`);
      }
    }
  });
  return compare(source, target, {schema, data});
}

/** Returns the list of differences between the snapshot taken and the target. */
export async function compare(source, target, snapshot) {
  const copy = await inTransaction(target, 'begin', async () => {
    const schema = await describe(target);
    return {schema, data: await readRows(target, schema)};
  });
  const canonical = (list) => list.map((item) => JSON.stringify(Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1))))).sort().join('\n');
  const differences = [];
  for (const part of ['enums', 'sequences', 'owned', 'functions', 'columns', 'constraints', 'indexes', 'triggers']) {
    // PostgREST-independent objects only; RLS flags are intentionally stricter on the target.
    if (canonical(snapshot.schema[part]) !== canonical(copy.schema[part])) differences.push('schema ' + part);
  }
  const names = (s) => s.tables.map((t) => t.name).join();
  if (names(snapshot.schema) !== names(copy.schema)) differences.push('table list');
  for (const table of snapshot.schema.tables) {
    if (canonical(snapshot.data[table.name]) !== canonical(copy.data[table.name] ?? [])) differences.push('rows in ' + table.name);
  }
  return {differences, tables: snapshot.schema.tables.length, rowCount: Object.values(snapshot.data).reduce((n, r) => n + r.length, 0), snapshot, copy};
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const {Client} = createRequire(path.join(root, 'backend/package.json'))('pg');
  const open = async (file) => {
    const url = new URL(readFileSync(path.join(root, '.local', file), 'utf8').replace(/^\uFEFF/, '').trim());
    url.search = '';
    const caFile = path.join(root, '.local/supabase-ca.crt');
    let ca;
    if (url.hostname.includes('supabase')) { try { ca = readFileSync(caFile, 'utf8'); } catch { /* system roots */ } }
    const client = new Client({connectionString: url.toString(), ssl: {rejectUnauthorized: true, ...(ca ? {ca} : {})}, types: {getTypeParser: () => (v) => v}});
    await client.connect();
    return {client, host: url.hostname};
  };
  // Once the site runs on the target, copying again would overwrite newer data.
  if (existsSync(path.join(root, '.local/database-switched'))) throw new Error('The live site already uses the target database; refusing to copy over it.');
  const source = await open('db-url.txt');
  const target = await open('supabase-url.txt');
  try {
    if (source.host !== 'db.prisma.io' || !target.host.endsWith('.supabase.com') && !target.host.endsWith('.supabase.co')) throw new Error('Unexpected source or target host');
    const result = await copyDatabase(source.client, target.client, {replace: process.argv.includes('--replace'), log: console.log});
    console.log(`${result.tables} tables, ${result.rowCount} rows.`);
    if (result.differences.length) { console.log('DIFFERENCES:', result.differences.join('; ')); process.exitCode = 1; }
    else console.log('VERIFIED: schema and every row match.');
  } finally {
    await source.client.end();
    await target.client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
