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
-- طلب → موافقة/رفض → قيد التنفيذ (approved) → تم الشراء (done) → استلمت (received، يدخل المخزن).
alter table purchase_requests add column if not exists product_id uuid;
alter table purchase_requests add column if not exists requested_by_username text;
alter table purchase_requests add column if not exists decided_by_name text;
alter table purchase_requests add column if not exists decided_at timestamptz;
alter table purchase_requests add column if not exists decision_note text not null default '';
alter table purchase_requests add column if not exists received_by_name text;
alter table purchase_requests add column if not exists received_at timestamptz;
alter table purchase_requests add column if not exists received_quantity numeric(12,2);
alter table purchase_requests drop constraint if exists purchase_requests_status_check;
alter table purchase_requests add constraint purchase_requests_status_check check (status in ('pending','approved','rejected','done','received'));
`;

export const purchaseCreateSchema = z.object({
  quantity: z.coerce.number().positive().max(1_000_000),
  item: z.string().trim().min(1).max(300),
  notes: z.string().trim().max(2000).default(""),
  productId: z.string().uuid().nullish(),
});
export const purchaseRejectSchema = z.object({ note: z.string().trim().max(500).default("") });
export const purchaseReceiveSchema = z.object({
  quantity: z.coerce.number().positive().max(1_000_000),
  // An existing product, or "new" to add the item to المنتجات.
  productId: z.union([z.string().uuid(), z.literal("new")]),
});

export const purchaseFulfillSchema = z.object({
  unitPrice: z.coerce.number().min(0).max(100_000_000),
  details: z.string().trim().max(2000).default(""),
});

export const PURCHASE_COLUMNS = `id, quantity::float8 as quantity, item, notes, status,
  unit_price::float8 as "unitPrice", total_price::float8 as "totalPrice", fulfill_details as "details",
  requested_by_name as "requestedByName", requested_at as "requestedAt",
  fulfilled_by_name as "fulfilledByName", fulfilled_at as "fulfilledAt",
  product_id as "productId", (select p.product_name from products p where p.id = purchase_requests.product_id) as "productName",
  requested_by::text as "requestedById", requested_by_username as "requestedByUsername",
  decided_by_name as "decidedByName", decision_note as "decisionNote",
  received_by_name as "receivedByName", received_at as "receivedAt", received_quantity::float8 as "receivedQuantity"`;
