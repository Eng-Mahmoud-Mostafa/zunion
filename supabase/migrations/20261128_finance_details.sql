-- Add real supplier/source identities and new-entry metadata without changing
-- historical financial rows. Run only on the verified transaction database.
begin;
set local lock_timeout = '5s';
create table if not exists public.suppliers (
 id uuid primary key default gen_random_uuid(),
 name text not null check (length(trim(name)) between 1 and 150),
 created_at timestamptz not null default now()
);
create unique index if not exists suppliers_name_unique on public.suppliers(lower(trim(name)));
create table if not exists public.payment_sources (
 id uuid primary key default gen_random_uuid(),
 name text not null check (length(trim(name)) between 1 and 100),
 created_at timestamptz not null default now()
);
create unique index if not exists payment_sources_name_unique on public.payment_sources(lower(trim(name)));
create sequence if not exists public.finance_receipt_number_seq;
-- Add without DEFAULT first: existing rows retain their actual metadata.
alter table public.transactions add column if not exists receipt_number text;
alter table public.transactions alter column receipt_number set default ('F-' || lpad(nextval('public.finance_receipt_number_seq')::text, 12, '0'));
alter table public.transactions add column if not exists supplier_id uuid references public.suppliers(id) on delete restrict;
alter table public.transactions add column if not exists payment_source_id uuid references public.payment_sources(id) on delete restrict;
alter table public.transactions add column if not exists quantity integer;
alter table public.transactions add column if not exists unit_price numeric(18,2);
alter table public.transactions add column if not exists item_name text;
alter table public.transactions add column if not exists payment_method text;
alter table public.transactions add column if not exists from_name text;
-- The existing order_id FK belongs to the legacy Supabase order store. New
-- backend order links are validated by the server against the actual order DB.
alter table public.transactions add column if not exists backend_order_id uuid;
-- User IDs differ between the existing stores. Retain explicit server-authored
-- provenance instead of inventing an identity or violating the Supabase FK.
alter table public.transactions add column if not exists actor_id uuid;
alter table public.transactions add column if not exists actor_store text check(actor_store in ('backend','supabase'));
alter table public.transactions add column if not exists actor_name text;
create unique index if not exists transactions_receipt_number_unique on public.transactions(receipt_number) where receipt_number is not null;
create index if not exists transactions_supplier_date on public.transactions(supplier_id,date,id);
create index if not exists transactions_backend_order_idx on public.transactions(backend_order_id) where backend_order_id is not null;
do $constraints$
begin
 if not exists(select 1 from pg_constraint where conrelid='public.transactions'::regclass and conname='transactions_item_total_valid') then
  alter table public.transactions add constraint transactions_item_total_valid check (
   (quantity is null and unit_price is null) or
   (quantity > 0 and unit_price >= 0 and quantity is not null and unit_price is not null and round(quantity * unit_price,2)=amount)
  ) not valid;
 end if;
end $constraints$;
alter table public.suppliers enable row level security;
alter table public.payment_sources enable row level security;
revoke all on public.suppliers,public.payment_sources,public.finance_receipt_number_seq from public;
do $grants$
declare role_name text;
begin
 foreach role_name in array array['anon','authenticated'] loop
  if exists(select 1 from pg_roles where rolname=role_name) then
   execute format('revoke all on public.suppliers,public.payment_sources,public.finance_receipt_number_seq from %I',role_name);
  end if;
 end loop;
 if exists(select 1 from pg_roles where rolname='service_role') then
  grant select,insert on public.suppliers,public.payment_sources to service_role;
  grant usage on sequence public.finance_receipt_number_seq to service_role;
 end if;
end $grants$;
notify pgrst, 'reload schema';
commit;
