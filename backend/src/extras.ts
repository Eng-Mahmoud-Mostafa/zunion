import { query } from "./db.js";

// Additive schema: which worker a fingerprint employee is paid as, and what each order cost.
export const EXTRAS_DDL = `
alter table attendance_employees add column if not exists worker_id uuid;
create table if not exists order_costs (
 order_id uuid primary key references orders(id) on delete cascade,
 materials numeric(12,2) not null default 0 check (materials >= 0),
 wages numeric(12,2) not null default 0 check (wages >= 0),
 updated_by text not null default '',
 updated_at timestamptz not null default now()
);
do $$ declare g record; begin
 for g in select distinct c.relname,a.grantee from pg_class c join pg_namespace n on n.oid=c.relnamespace cross join lateral aclexplode(c.relacl) a
 where n.nspname='public' and c.relname='order_costs' and (a.grantee=0 or pg_get_userbyid(a.grantee) in ('anon','authenticated')) loop
 execute format('revoke all on public.%I from %s',g.relname,case when g.grantee=0 then 'PUBLIC' else quote_ident(pg_get_userbyid(g.grantee)) end);
 end loop;
end $$;
alter table order_costs enable row level security;
`;

const THRESHOLD_KEY = "low_stock_threshold";

/** One limit for every product; null until someone sets it, so nothing is flagged by surprise. */
export async function lowStockThreshold(): Promise<number | null> {
  try {
    const { rows } = await query<{ value: string }>("select value from app_settings where key=$1", [THRESHOLD_KEY]);
    const value = rows[0]?.value?.trim();
    return value ? Number(value) : null;
  } catch {
    return null;
  }
}

export async function saveLowStockThreshold(value: number | null, actor: string) {
  await query(`create table if not exists app_settings (key text primary key, value text not null, updated_at timestamptz not null default now(), updated_by text)`);
  await query(
    `insert into app_settings (key, value, updated_at, updated_by) values ($1, $2, now(), $3)
     on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`,
    [THRESHOLD_KEY, value === null ? "" : String(value), actor],
  );
}
