// The customer's order tracking link: one signed link per order that shows the
// current stage. Nothing is stored; the signature makes links unguessable.
import crypto from "node:crypto";
import { config } from "./config.js";

const sign = (orderId: string) =>
  crypto.createHmac("sha256", config.cookieSecret).update(`order-tracking:${orderId}`).digest("base64url").slice(0, 24);

export const trackingToken = (orderId: string) => `${orderId}.${sign(orderId)}`;

/** The order id a link was signed for, or null. */
export function trackedOrderId(token: string): string | null {
  const match = token.match(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([A-Za-z0-9_-]{24})$/i);
  if (!match) return null;
  return crypto.timingSafeEqual(Buffer.from(match[2]), Buffer.from(sign(match[1]))) ? match[1] : null;
}

type TrackedOrder = {
  order_number: string;
  type: string | null;
  delivery_date: unknown;
  work_stage: string;
  status: string;
};

const STEPS = ["تم استلام الأوردر", "في التشغيل", "في التشطيب", "جاهز للاستلام", "تم التسليم"];

/** Index into STEPS, or -1 for a cancelled order. */
export function trackingStep(order: { work_stage: string; status: string }): number {
  const { work_stage: stage, status } = order;
  if (stage === "cancelled" || status === "CANCELLED") return -1;
  if (status === "DELIVERED") return 4;
  if (stage === "completed" || status === "READY" || status === "CUSTOMER_MESSAGED") return 3;
  if (stage === "finishing") return 2;
  if (stage === "operation" || status === "SENT_TO_WORKER" || status === "WORKER_STARTED") return 1;
  return 0;
}

const escape = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

function date(value: unknown) {
  if (value instanceof Date) return `${value.getDate()}/${value.getMonth() + 1}/${value.getFullYear()}`;
  const match = String(value ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${Number(match[3])}/${Number(match[2])}/${match[1]}` : "";
}

/** A self-contained page. It carries no names, prices or phone numbers. */
export function trackingPage(order: TrackedOrder | null): string {
  let body = `<h2>الرابط غير صحيح</h2><p>لم نجد هذا الأوردر. تأكد من الرابط أو تواصل معنا.</p>`;
  if (order) {
    const step = trackingStep(order);
    const delivery = date(order.delivery_date);
    body = `<p class="label">أوردر رقم</p><h2 dir="ltr">${escape(order.order_number)}</h2>
      <p class="meta">${escape(order.type)}${delivery && step >= 0 && step < 3 ? ` · التسليم المتوقع <bdi>${delivery}</bdi>` : ""}</p>
      ${step < 0
        ? `<p class="cancelled">تم إلغاء هذا الأوردر</p>`
        : `<ol>${STEPS.map((label, index) => `<li class="${index < step ? "done" : index === step ? "now" : ""}"${index === step ? ' aria-current="step"' : ""}>${label}</li>`).join("")}</ol>`}`;
  }
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Zunion | متابعة الأوردر</title><style>
body{margin:0;background:#f3f4f6;font-family:Tahoma,Arial,sans-serif;color:#0b2341;text-align:center}
main{max-width:420px;margin:24px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 8px 30px rgba(0,0,0,.08)}
header{background:#d90416;color:#fff;font-size:28px;font-weight:800;padding:18px;direction:ltr}
section{padding:22px}h2{margin:4px 0;font-size:30px}.label,.meta{color:#6b7280;margin:4px 0}
ol{list-style:none;padding:0;margin:22px 0 0;text-align:right}
li{position:relative;padding:12px 44px 12px 12px;margin:8px 0;border-radius:12px;background:#f3f4f6;color:#9ca3af;font-weight:700}
li:before{content:"";position:absolute;right:14px;top:50%;width:16px;height:16px;margin-top:-8px;border-radius:50%;background:#d1d5db}
li.done{color:#166534;background:#ecfdf3}li.done:before{background:#16a34a}
li.now{color:#fff;background:#d90416;font-size:19px}li.now:before{background:#fff}
.cancelled{color:#d90416;font-weight:800}footer{color:#9ca3af;font-size:12px;padding:0 0 18px}
</style></head><body><main><header>Zunion</header><section>${body}</section><footer>حدّث الصفحة لمعرفة آخر حالة</footer></main></body></html>`;
}
