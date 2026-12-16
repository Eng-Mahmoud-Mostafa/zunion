import { useCallback, useEffect, useState } from "react";
import { formatMoney, formatNumber } from "../utils/formatters";

type Status = "pending" | "approved" | "rejected" | "done" | "received";

type PurchaseRequest = {
  id: string;
  quantity: number;
  item: string;
  notes: string;
  status: Status;
  unitPrice: number | null;
  totalPrice: number | null;
  details: string;
  requestedByName: string;
  requestedAt: string;
  fulfilledByName: string | null;
  fulfilledAt: string | null;
  productId: string | null;
  productName: string | null;
  decidedByName: string | null;
  decisionNote: string;
  receivedByName: string | null;
  receivedAt: string | null;
  receivedQuantity: number | null;
  canDecide: boolean;
  canReceive: boolean;
};

type Props = {
  canCreate: boolean;
  canFulfill: boolean;
  request: <T>(path: string, options?: RequestInit) => Promise<T>;
};

const STATUS: Record<Status, { label: string; badge: string }> = {
  pending: { label: "مستني الموافقة", badge: "badge-amber" },
  approved: { label: "قيد التنفيذ", badge: "badge-blue" },
  done: { label: "تم الشراء", badge: "badge-green" },
  received: { label: "وصل", badge: "badge-green" },
  rejected: { label: "مرفوض", badge: "badge-red" },
};

const when = (value: string | null) => (value ? new Date(value).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }) : "");

/** قسم المشتريات كروت: طلب → موافقة/رفض → قيد التنفيذ → تم الشراء → استلمت (يدخل المخزن). */
export default function PurchasesPage({ canCreate, canFulfill, request }: Props) {
  const [rows, setRows] = useState<PurchaseRequest[]>([]);
  const [products, setProducts] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [quantity, setQuantity] = useState("");
  const [item, setItem] = useState("");
  const [notes, setNotes] = useState("");
  const [filter, setFilter] = useState<"all" | Status>("all");
  // What is being typed on each card (price, details, reject reason, arrival).
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  const draft = (id: string, key: string, fallback = "") => drafts[id]?.[key] ?? fallback;
  const setDraft = (id: string, key: string, value: string) => setDrafts((current) => ({ ...current, [id]: { ...current[id], [key]: value } }));

  const load = useCallback(async () => {
    try {
      const [data, list] = await Promise.all([
        request<{ requests: PurchaseRequest[] }>("/api/purchases"),
        request<{ products: { id: string; name: string }[] }>("/api/purchases/products"),
      ]);
      setRows(data.requests);
      setProducts(list.products);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تحميل الطلبات");
    }
  }, [request]);

  useEffect(() => { void load(); }, [load]);

  async function send(path: string, method: string, body: unknown, failure: string) {
    setError(""); setBusy(true);
    try {
      await request(path, { method, body: JSON.stringify(body) });
      await load();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : failure);
      await load();
      return false;
    } finally { setBusy(false); }
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    // Typing a product's exact name ties the request to it.
    const productId = products.find((product) => product.name.trim() === item.trim())?.id ?? null;
    if (await send("/api/purchases", "POST", { quantity: Number(quantity), item, notes, productId }, "تعذر إرسال الطلب")) {
      setQuantity(""); setItem(""); setNotes("");
    }
  }

  const act = (row: PurchaseRequest, action: string, body: unknown = {}) => send(`/api/purchases/${row.id}/${action}`, "PATCH", body, "تعذر تنفيذ الإجراء");
  const shown = rows.filter((row) => filter === "all" || row.status === filter);
  const count = (status: Status) => rows.filter((row) => row.status === status).length;

  return (
    <div className="purchases-page">
      {canCreate && (
        <section className="panel">
          <h3>طلب شراء جديد</h3>
          <form onSubmit={create}>
            <div className="form-grid two">
              <label>العدد<input type="number" min="1" step="any" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} required /></label>
              <label>النوع / الوصف<input list="purchase-products" value={item} onChange={(e) => setItem(e.target.value)} placeholder="مثال: تيشيرت بولو أحمر" maxLength={300} required /></label>
              <label>ملاحظات<input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} /></label>
            </div>
            <datalist id="purchase-products">{products.map((product) => <option key={product.id} value={product.name} />)}</datalist>
            <div className="nf-actionbar">
              <button type="submit" className="primary-btn nf-btn" disabled={busy || !quantity || !item.trim()}>إرسال الطلب</button>
            </div>
          </form>
        </section>
      )}

      <section className="panel">
        <div className="attendance-totals-head">
          <h3>طلبات الشراء {count("pending") > 0 && <span className="badge badge-amber">{formatNumber(count("pending"))} مستني الموافقة</span>}</h3>
          <label className="attendance-month-select">
            <span>الحالة</span>
            <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
              <option value="all">الكل</option>
              {(Object.keys(STATUS) as Status[]).map((status) => <option key={status} value={status}>{STATUS[status].label} ({formatNumber(count(status))})</option>)}
            </select>
          </label>
        </div>
        {error && <p className="tab-confirm-error">{error}</p>}
        {shown.length === 0 && <p className="muted" style={{ textAlign: "center" }}>لا توجد طلبات.</p>}
        <div className="purchase-cards">
          {shown.map((row) => {
            const price = draft(row.id, "price");
            const arrived = draft(row.id, "quantity", String(row.quantity));
            const product = draft(row.id, "product", row.productId ?? "");
            return (
              <article key={row.id} className="purchase-card">
                <header>
                  <strong>{row.item}</strong>
                  <span className={`badge ${STATUS[row.status].badge}`}>{STATUS[row.status].label}</span>
                </header>
                <dl>
                  <div><dt>العدد</dt><dd>{formatNumber(row.quantity)}</dd></div>
                  <div><dt>طلبه</dt><dd>{row.requestedByName}</dd></div>
                  <div><dt>التاريخ</dt><dd>{when(row.requestedAt)}</dd></div>
                  {row.notes && <div><dt>ملاحظات</dt><dd>{row.notes}</dd></div>}
                  {row.decidedByName && <div><dt>{row.status === "rejected" ? "رفضه" : "وافق عليه"}</dt><dd>{row.decidedByName}</dd></div>}
                  {row.decisionNote && <div><dt>سبب الرفض</dt><dd>{row.decisionNote}</dd></div>}
                  {row.unitPrice != null && <div><dt>سعر القطعة</dt><dd>{formatMoney(row.unitPrice)}</dd></div>}
                  {row.totalPrice != null && <div><dt>الإجمالي</dt><dd>{formatMoney(row.totalPrice)}</dd></div>}
                  {row.details && <div><dt>تفاصيل</dt><dd>{row.details}</dd></div>}
                  {row.fulfilledByName && <div><dt>اشتراه</dt><dd>{row.fulfilledByName} — {when(row.fulfilledAt)}</dd></div>}
                  {row.receivedByName && <div><dt>استلمه</dt><dd>{row.receivedByName} — {formatNumber(row.receivedQuantity ?? 0)} في {row.productName}</dd></div>}
                </dl>

                {row.canDecide && (
                  <footer>
                    <input aria-label="سبب الرفض" placeholder="سبب الرفض (اختياري)" value={draft(row.id, "note")} onChange={(e) => setDraft(row.id, "note", e.target.value)} maxLength={500} />
                    <div className="purchase-card-buttons">
                      <button type="button" className="primary-btn compact" disabled={busy} onClick={() => void act(row, "approve")}>موافقة</button>
                      <button type="button" className="ghost-btn compact" disabled={busy} onClick={() => void act(row, "reject", { note: draft(row.id, "note") })}>رفض</button>
                    </div>
                  </footer>
                )}

                {canFulfill && row.status === "approved" && (
                  <footer>
                    <input type="number" min="0" step="any" inputMode="decimal" aria-label="سعر القطعة" placeholder="سعر القطعة" value={price} onChange={(e) => setDraft(row.id, "price", e.target.value)} />
                    <input aria-label="تفاصيل" placeholder="تفاصيل" value={draft(row.id, "details")} onChange={(e) => setDraft(row.id, "details", e.target.value)} maxLength={2000} />
                    {price !== "" && <small className="muted">الإجمالي: {formatMoney(row.quantity * Number(price))}</small>}
                    <div className="purchase-card-buttons">
                      <button type="button" className="primary-btn compact" disabled={busy || price === ""} onClick={() => void act(row, "fulfill", { unitPrice: Number(price), details: draft(row.id, "details") })}>تم الشراء</button>
                    </div>
                  </footer>
                )}

                {row.canReceive && (
                  <footer>
                    <label>الكمية المستلمة<input type="number" min="0" max={row.quantity} step="any" inputMode="decimal" value={arrived} onChange={(e) => setDraft(row.id, "quantity", e.target.value)} /></label>
                    <label>يدخل على منتج
                      <select value={product} onChange={(e) => setDraft(row.id, "product", e.target.value)}>
                        <option value="">اختر المنتج</option>
                        <option value="new">+ منتج جديد: {row.item}</option>
                        {products.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                      </select>
                    </label>
                    <div className="purchase-card-buttons">
                      <button type="button" className="primary-btn compact" disabled={busy || !product || !(Number(arrived) > 0)} onClick={() => void act(row, "receive", { quantity: Number(arrived), productId: product })}>استلمت</button>
                    </div>
                  </footer>
                )}
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
