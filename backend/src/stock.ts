import { z } from "zod";

/** المخزن: quantity lives on products; every change is a stock_movements row; requests are answered by the storekeeper. Idempotent DDL. */
export const STOCK_DDL = `
alter table products add column if not exists quantity numeric(12,2) not null default 0;
alter table products add column if not exists unit text not null default 'قطعة';
alter table products drop constraint if exists products_quantity_check;
alter table products add constraint products_quantity_check check (quantity >= 0);

create table if not exists stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  change numeric(12,2) not null,
  quantity_after numeric(12,2) not null,
  reason text not null default 'adjust',
  note text not null default '',
  request_id uuid,
  by_user_id uuid,
  by_name text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists stock_movements_product_idx on stock_movements (product_id, created_at desc);

create table if not exists stock_requests (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  quantity numeric(12,2) not null check (quantity > 0),
  notes text not null default '',
  status text not null default 'pending' check (status in ('pending','available','rejected')),
  requested_by_username text not null,
  requested_by_name text not null default '',
  requested_at timestamptz not null default now(),
  decided_by_name text,
  decided_at timestamptz,
  decision_note text not null default ''
);
create index if not exists stock_requests_status_idx on stock_requests (status, requested_at desc);
`;

export const stockAdjustSchema = z.object({
  change: z.coerce.number().refine((value) => value !== 0, "اكتب الكمية").refine((value) => Math.abs(value) <= 1_000_000, "كمية غير صحيحة"),
  note: z.string().trim().max(500).default(""),
});
export const stockRequestSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.coerce.number().positive().max(1_000_000),
  notes: z.string().trim().max(1000).default(""),
});
export const stockRejectSchema = z.object({ note: z.string().trim().max(500).default("") });

export const STOCK_REQUEST_SELECT = `r.id, r.product_id as "productId", p.product_name as "productName", p.unit, r.quantity::float8 as quantity,
  r.notes, r.status, r.requested_by_name as "requestedByName", r.requested_at as "requestedAt",
  r.decided_by_name as "decidedByName", r.decided_at as "decidedAt", r.decision_note as "decisionNote"`;
