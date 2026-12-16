// حساب يومية العامل: what each worker earned (يومية) against what was paid or deducted.
// Payments are cash out, so financeRead.ts lists them as expenses straight from this table.
export const WORKER_ACCOUNT_DDL = `
create table if not exists worker_account_entries (
 id uuid primary key default gen_random_uuid(),
 worker_id uuid not null references workers(id) on delete restrict,
 entry_date date not null,
 kind text not null check (kind in ('wage','payment','deduction')),
 amount numeric(12,2) not null check (amount > 0),
 notes text not null default '',
 payment_method text not null default '',
 client_key uuid not null unique,
 created_by text not null default '',
 created_at timestamptz not null default now()
);
create index if not exists worker_account_entries_worker_idx on worker_account_entries (worker_id, entry_date);
create index if not exists worker_account_entries_date_idx on worker_account_entries (entry_date);
do $$ declare g record; begin
 for g in select distinct c.relname,a.grantee from pg_class c join pg_namespace n on n.oid=c.relnamespace cross join lateral aclexplode(c.relacl) a
 where n.nspname='public' and c.relname='worker_account_entries' and (a.grantee=0 or pg_get_userbyid(a.grantee) in ('anon','authenticated')) loop
 execute format('revoke all on public.%I from %s',g.relname,case when g.grantee=0 then 'PUBLIC' else quote_ident(pg_get_userbyid(g.grantee)) end);
 end loop;
end $$;
alter table worker_account_entries enable row level security;
`;
