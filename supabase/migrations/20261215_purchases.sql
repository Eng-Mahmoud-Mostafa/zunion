-- قسم المشتريات (Purchases). Idempotent and additive: safe to run more than once.
-- Run the enum statement on its own first (Postgres cannot use a new enum value in the same transaction that adds it).
alter type user_role add value if not exists 'Purchasing';

create table if not exists purchase_requests (
  id uuid primary key default gen_random_uuid(),
  quantity numeric(12,2) not null check (quantity > 0),
  item text not null,
  notes text not null default '',
  status text not null default 'pending' check (status in ('pending','done')),
  unit_price numeric(12,2),
  total_price numeric(12,2),
  fulfill_details text not null default '',
  requested_by uuid,
  requested_by_name text not null default '',
  requested_at timestamptz not null default now(),
  fulfilled_by uuid,
  fulfilled_by_name text,
  fulfilled_at timestamptz
);
create index if not exists purchase_requests_status_idx on purchase_requests (status, requested_at desc);
alter table purchase_requests enable row level security; -- server-only, like the other business tables

-- New role. Never overwrites an existing row.
insert into roles (name, description, status, permissions, is_system_role)
values ('Purchasing', 'مسؤول مشتريات - طلبات الشراء فقط', 'active', '["purchases.view","purchases.fulfill"]'::jsonb, true)
on conflict (name) do nothing;
