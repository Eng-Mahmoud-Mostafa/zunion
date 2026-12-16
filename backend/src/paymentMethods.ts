import { query } from "./db.js";
import { DEFAULT_PAYMENT_METHODS, type PaymentMethod } from "./paymentMethodDefaults.js";

/** طرق الدفع: one JSON list in app_settings. Old payments keep the name written in their description. */
const KEY = "payment_methods";

export async function getPaymentMethods(): Promise<PaymentMethod[]> {
  try {
    const { rows } = await query<{ value: string }>("select value from app_settings where key = $1", [KEY]);
    const list = rows[0] ? (JSON.parse(rows[0].value) as PaymentMethod[]) : [];
    if (list.length) return list;
  } catch {
    // No settings table yet: the defaults apply.
  }
  return DEFAULT_PAYMENT_METHODS;
}

export async function savePaymentMethods(list: PaymentMethod[], actor: string) {
  await query(`create table if not exists app_settings (key text primary key, value text not null, updated_at timestamptz not null default now(), updated_by text)`);
  await query(
    `insert into app_settings (key, value, updated_at, updated_by) values ($1, $2, now(), $3)
     on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`,
    [KEY, JSON.stringify(list), actor],
  );
}
