import { z } from "zod";

/** Purchase requests (قسم المشتريات): written by supervisors / customer management / Master,
 * closed by the purchasing officer with «تم» + unit price + details. Idempotent DDL. */
export const PURCHASES_DDL = `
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
`;

export const purchaseCreateSchema = z.object({
  quantity: z.coerce.number().positive().max(1_000_000),
  item: z.string().trim().min(1).max(300),
  notes: z.string().trim().max(2000).default(""),
});

export const purchaseFulfillSchema = z.object({
  unitPrice: z.coerce.number().min(0).max(100_000_000),
  details: z.string().trim().max(2000).default(""),
});

export const PURCHASE_COLUMNS = `id, quantity::float8 as quantity, item, notes, status,
  unit_price::float8 as "unitPrice", total_price::float8 as "totalPrice", fulfill_details as "details",
  requested_by_name as "requestedByName", requested_at as "requestedAt",
  fulfilled_by_name as "fulfilledByName", fulfilled_at as "fulfilledAt"`;
