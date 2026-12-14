// The customers' order status page: one public link for everyone. A customer
// searches by order number or by their own number (customer code or phone) and
// learns only whether each order is ready or still being made.
import { whatsappNumber } from "./whatsapp.js";

export type TrackingSearch = { kind: "order" | "customer"; term: string };
export type TrackedOrder = { order_number: string; ready: boolean };
type Query = (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, any>> }>;

/** Latin digits, no spaces, bounded length. */
export const searchTerm = (value: unknown) =>
  String(value ?? "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/\s+/g, "")
    .slice(0, 30);

const isReady = (row: Record<string, any>) =>
  row.work_stage === "completed" || ["READY", "CUSTOMER_MESSAGED", "DELIVERED"].includes(row.status);

export async function findTrackedOrders(query: Query, { kind, term }: TrackingSearch): Promise<TrackedOrder[]> {
  if (!term) return [];
  const columns = "select o.order_number, o.work_stage::text as work_stage, o.status::text as status from orders o";
  const live = "o.draft = false and o.status::text <> 'CANCELLED' and o.work_stage::text <> 'cancelled'";
  let rows: Array<Record<string, any>>;
  if (kind === "order") {
    // Customers may leave out the leading zeros.
    if (!/^\d+$/.test(term)) return [];
    ({ rows } = await query(`${columns} where ${live} and ltrim(o.order_number, '0') = ltrim($1, '0') limit 1`, [term]));
  } else {
    // Delivered orders are finished business: only pending ones are listed.
    const phone = whatsappNumber(term)?.slice(-10) ?? "";
    ({ rows } = await query(
      `${columns} left join customers c on c.id = o.customer_id
       where ${live} and o.status::text <> 'DELIVERED' and (
         upper(o.customer_code_snapshot) = $1 or upper(c.code) = $1 or ($2 <> '' and (
           right(regexp_replace(coalesce(o.phone_snapshot, ''), '[^0-9]', '', 'g'), 10) = $2
           or right(regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g'), 10) = $2)))
       order by o.order_number desc limit 50`,
      [term.toUpperCase(), phone],
    ));
  }
  return rows.map((row) => ({ order_number: row.order_number, ready: isReady(row) }));
}

const escape = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** A self-contained page. It carries no names, prices or phone numbers from the database. */
export function trackingPage(search?: TrackingSearch, orders: TrackedOrder[] = [], notice = ""): string {
  const value = (kind: TrackingSearch["kind"]) => (search?.kind === kind ? escape(search.term) : "");
  const form = (kind: TrackingSearch["kind"], label: string, hint: string) =>
    `<form method="post"><label for="${kind}">${label}</label><div><input id="${kind}" name="${kind}" value="${value(kind)}" placeholder="${hint}" maxlength="30" required autocomplete="off" dir="ltr"><button>بحث</button></div></form>`;
  let result = "";
  if (notice) result = `<p class="empty">${escape(notice)}</p>`;
  else if (search) {
    result = orders.length
      ? `<ul>${orders.map((order) => `<li class="${order.ready ? "ready" : "working"}"><span>أوردر <bdi>${escape(order.order_number)}</bdi></span><strong>${order.ready ? "جاهز" : "قيد التنفيذ"}</strong></li>`).join("")}</ul>`
      : `<p class="empty">${search.kind === "order" ? "لم نجد أوردر بهذا الرقم" : "لا توجد أوردرات حالية بهذا الرقم"}</p>`;
  }
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Zunion | متابعة الأوردر</title><style>
body{margin:0;background:#f3f4f6;font-family:Tahoma,Arial,sans-serif;color:#0b2341}
main{max-width:420px;margin:24px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 8px 30px rgba(0,0,0,.08)}
header{background:#d90416;color:#fff;font-size:28px;font-weight:800;padding:18px;text-align:center;direction:ltr}
section{padding:20px}form{margin:0 0 18px}label{display:block;font-weight:700;margin-bottom:8px}
form div{display:flex;gap:8px}input{flex:1;min-width:0;font-size:18px;padding:12px;border:1px solid #d1d5db;border-radius:10px;text-align:center}
button{font:inherit;font-weight:800;color:#fff;background:#d90416;border:0;border-radius:10px;padding:0 20px;cursor:pointer}
ul{list-style:none;padding:0;margin:0}li{display:flex;justify-content:space-between;align-items:center;padding:14px;margin:8px 0;border-radius:12px;font-size:17px}
li.ready{background:#ecfdf3;color:#166534}li.working{background:#fff7ed;color:#9a3412}
.empty{text-align:center;color:#6b7280;font-weight:700}
</style></head><body><main><header>Zunion</header><section>${form("order", "رقم الأوردر", "00012")}${form("customer", "رقم العميل (الكود أو التليفون)", "A-0001")}${result}</section></main></body></html>`;
}
