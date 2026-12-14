// Automatic WhatsApp updates to clients through Meta's WhatsApp Cloud API.
// Switched off unless WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID are set.
import { query } from "./db.js";

export type WhatsAppKind = "created";
type Order = Record<string, any>;

export const WHATSAPP_DDL = `create table if not exists whatsapp_messages (
  order_id uuid not null references orders(id) on delete cascade,
  kind text not null,
  status text not null default 'sending',
  phone text,
  message_id text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (order_id, kind)
);
alter table whatsapp_messages enable row level security;`;

// Template names as registered in WhatsApp Manager; each can be overridden.
const templateName = (kind: WhatsAppKind) =>
  process.env[`WHATSAPP_TEMPLATE_${kind.toUpperCase()}`]?.trim() || `zunion_order_${kind}`;

export const whatsappEnabled = () =>
  Boolean(process.env.WHATSAPP_ACCESS_TOKEN?.trim() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim());

/** International digits without "+", as the Cloud API expects. Null when unusable. */
export function whatsappNumber(value: unknown): string | null {
  const digits = String(value ?? "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[\s\-().]/g, "");
  const egyptian = digits.match(/^(?:\+20|0020|20|0)?(1[0125]\d{8})$/);
  if (egyptian) return `20${egyptian[1]}`;
  // Other countries only when written in international form.
  const international = digits.match(/^(?:\+|00)([1-9]\d{7,14})$/);
  return international && !international[1].startsWith("20") ? international[1] : null;
}

/**
 * One message per order, when it is created; its link shows whether the order is
 * finished. A draft is silent until published, and a ساده (ready-made) sale is
 * handed over at once, so it gets none.
 */
export function whatsappKinds(previous: Order | null, current: Order): WhatsAppKind[] {
  if (current.draft || current.type === "ساده") return [];
  return !previous || previous.draft ? ["created"] : [];
}

// Template parameters may not be empty or contain line breaks, tabs or long runs of spaces.
const parameter = (value: unknown, fallback: string) =>
  String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || fallback;

function deliveryDate(value: unknown) {
  if (value instanceof Date) return `${value.getDate()}/${value.getMonth() + 1}/${value.getFullYear()}`;
  const match = String(value ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${Number(match[3])}/${Number(match[2])}/${match[1]}` : "يحدد لاحقاً";
}

// Opens the public status page with this order already looked up.
const trackingLink = (orderNumber: unknown) =>
  `${(process.env.PUBLIC_APP_URL?.trim() || "https://zunion.vercel.app").replace(/\/+$/, "")}/track?order=${encodeURIComponent(String(orderNumber ?? ""))}`;

export function templateMessage(kind: WhatsAppKind, order: Order, to: string) {
  const values = [parameter(order.customer_name_snapshot, "عميلنا"), parameter(order.order_number, "-")];
  values.push(deliveryDate(order.delivery_date), trackingLink(order.order_number));
  return {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name: templateName(kind),
      language: { code: process.env.WHATSAPP_TEMPLATE_LANG?.trim() || "ar" },
      components: [{ type: "body", parameters: values.map((text) => ({ type: "text", text })) }],
    },
  };
}

async function send(kind: WhatsAppKind, order: Order, to: string): Promise<string> {
  const version = process.env.WHATSAPP_API_VERSION?.trim() || "v24.0";
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID!.trim();
  const response = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(phoneId)}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN!.trim()}`, "Content-Type": "application/json" },
    body: JSON.stringify(templateMessage(kind, order, to)),
    signal: AbortSignal.timeout(6000),
  });
  const body = (await response.json().catch(() => ({}))) as { messages?: { id?: string }[]; error?: { code?: number; message?: string } };
  if (!response.ok) throw new Error(`Meta ${response.status} ${body.error?.code ?? ""} ${body.error?.message ?? ""}`.trim());
  return body.messages?.[0]?.id ?? "";
}

/**
 * Sends each stage message at most once per order. Never throws: an order must
 * save even when WhatsApp is down or misconfigured.
 */
export async function sendOrderWhatsApp(previous: Order | null, current: Order): Promise<void> {
  if (!whatsappEnabled()) return;
  for (const kind of whatsappKinds(previous, current)) {
    try {
      const to = whatsappNumber(current.phone_snapshot);
      if (!to) return;
      // Claim first so concurrent saves cannot send twice; only a failed attempt may be retried.
      const claimed = await query(
        `insert into whatsapp_messages(order_id, kind, phone) values($1,$2,$3)
         on conflict (order_id, kind) do update set status='sending', phone=excluded.phone, error=null, updated_at=now()
         where whatsapp_messages.status='failed' returning kind`,
        [current.id, kind, to],
      );
      if (!claimed.rows.length) continue;
      let status = "sent", messageId = "", error = "";
      try {
        messageId = await send(kind, current, to);
      } catch (failure) {
        status = "failed";
        error = String((failure as Error)?.message ?? failure).slice(0, 300);
        console.error("[whatsapp] send failed", kind, current.order_number, error);
      }
      await query("update whatsapp_messages set status=$3, message_id=$4, error=$5, updated_at=now() where order_id=$1 and kind=$2",
        [current.id, kind, status, messageId || null, error || null]);
      await query("insert into audit_logs(action,entity_type,entity_id,new_value_json) values($1,'orders',$2,$3::jsonb)",
        [status === "sent" ? "WHATSAPP_SENT" : "WHATSAPP_FAILED", current.id,
          JSON.stringify({ order_number: current.order_number, message: kind, ...(error ? { error } : {}) })]);
    } catch (failure) {
      console.error("[whatsapp] could not process", kind, (failure as Error)?.message ?? failure);
    }
  }
}
