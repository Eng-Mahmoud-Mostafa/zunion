import { useCallback, useEffect, useState } from "react";
import { formatMoney, formatNumber } from "../utils/formatters";

type PurchaseRequest = {
  id: string;
  quantity: number;
  item: string;
  notes: string;
  status: "pending" | "done";
  unitPrice: number | null;
  totalPrice: number | null;
  details: string;
  requestedByName: string;
  requestedAt: string;
  fulfilledByName: string | null;
  fulfilledAt: string | null;
};

type Props = {
  canCreate: boolean;
  canFulfill: boolean;
  request: <T>(path: string, options?: RequestInit) => Promise<T>;
};

const when = (value: string | null) => (value ? new Date(value).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }) : "");

/** قسم المشتريات. Writers (create) add requests; the purchasing officer (fulfill) closes them with «تم» + unit price + details. */
export default function PurchasesPage({ canCreate, canFulfill, request }: Props) {
  const [rows, setRows] = useState<PurchaseRequest[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [quantity, setQuantity] = useState("");
  const [item, setItem] = useState("");
  const [notes, setNotes] = useState("");
  // What the purchasing officer is typing, per request, so each row keeps its own values.
  const [drafts, setDrafts] = useState<Record<string, { price: string; details: string }>>({});
  const draftOf = (id: string) => drafts[id] ?? { price: "", details: "" };
  const setDraft = (id: string, change: Partial<{ price: string; details: string }>) =>
    setDrafts((current) => ({ ...current, [id]: { ...(current[id] ?? { price: "", details: "" }), ...change } }));
  const [filter, setFilter] = useState<"all" | "pending" | "done">("all");

  const load = useCallback(async () => {
    try {
      const data = await request<{ requests: PurchaseRequest[] }>("/api/purchases");
      setRows(data.requests);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تحميل الطلبات");
    }
  }, [request]);

  useEffect(() => { void load(); }, [load]);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setError(""); setBusy(true);
    try {
      await request("/api/purchases", { method: "POST", body: JSON.stringify({ quantity: Number(quantity), item, notes }) });
      setQuantity(""); setItem(""); setNotes("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر إرسال الطلب");
    } finally { setBusy(false); }
  }

  async function fulfill(id: string) {
    const { price, details } = draftOf(id);
    if (price === "") return;
    setError(""); setBusy(true);
    try {
      await request(`/api/purchases/${id}/fulfill`, { method: "PATCH", body: JSON.stringify({ unitPrice: Number(price), details }) });
      setDrafts((current) => { const { [id]: _done, ...rest } = current; return rest; });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر إقفال الطلب");
    } finally { setBusy(false); }
  }

  const shown = rows.filter((row) => filter === "all" || row.status === filter);
  const pending = rows.filter((row) => row.status === "pending").length;

  return (
    <div className="purchases-page">
      {canCreate && (
        <section className="panel">
          <h3>طلب شراء جديد</h3>
          <form onSubmit={create}>
            <div className="form-grid two">
              <label>العدد<input type="number" min="1" step="any" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} required /></label>
              <label>النوع / الوصف<input value={item} onChange={(e) => setItem(e.target.value)} placeholder="مثال: تيشيرت بولو أحمر" maxLength={300} required /></label>
              <label>ملاحظات<input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} /></label>
            </div>
            <div className="nf-actionbar">
              <button type="submit" className="primary-btn nf-btn" disabled={busy || !quantity || !item.trim()}>إرسال الطلب</button>
            </div>
          </form>
        </section>
      )}

      <section className="panel">
        <div className="attendance-totals-head">
          <h3>طلبات الشراء {pending > 0 && <span className="badge badge-amber">{formatNumber(pending)} قيد الشراء</span>}</h3>
          <label className="attendance-month-select">
            <span>الحالة</span>
            <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
              <option value="all">الكل</option>
              <option value="pending">قيد الشراء</option>
              <option value="done">تم</option>
            </select>
          </label>
        </div>
        {error && <p className="tab-confirm-error">{error}</p>}
        <div className="table-wrap accounts-table">
          <table>
            <thead><tr><th>العدد</th><th>النوع / الوصف</th><th>ملاحظات</th><th>طلبه</th><th>الحالة</th><th>سعر القطعة</th><th>الإجمالي</th><th>تفاصيل</th><th>اشتراه</th></tr></thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={9} className="muted" style={{ textAlign: "center" }}>لا توجد طلبات.</td></tr>}
              {shown.map((row) => {
                // The officer fills the price and details right in their columns.
                const editing = canFulfill && row.status === "pending";
                const draft = draftOf(row.id);
                const onEnter = (e: React.KeyboardEvent) => { if (e.key === "Enter" && !busy) void fulfill(row.id); };
                return (
                  <tr key={row.id}>
                    <td>{formatNumber(row.quantity)}</td>
                    <td>{row.item}</td>
                    <td>{row.notes || "—"}</td>
                    <td>{row.requestedByName}<br /><small className="muted">{when(row.requestedAt)}</small></td>
                    <td><span className={`badge ${row.status === "done" ? "badge-green" : "badge-amber"}`}>{row.status === "done" ? "تم" : "قيد الشراء"}</span></td>
                    <td>{editing
                      ? <input className="purchase-price" type="number" min="0" step="any" inputMode="decimal" aria-label="سعر القطعة" placeholder="سعر القطعة" value={draft.price} onChange={(e) => setDraft(row.id, { price: e.target.value })} onKeyDown={onEnter} />
                      : row.unitPrice == null ? "—" : formatMoney(row.unitPrice)}</td>
                    <td>{editing
                      ? (draft.price === "" ? "—" : formatMoney(row.quantity * Number(draft.price)))
                      : row.totalPrice == null ? "—" : formatMoney(row.totalPrice)}</td>
                    <td>{editing
                      ? <input className="purchase-details" aria-label="تفاصيل" placeholder="تفاصيل" value={draft.details} onChange={(e) => setDraft(row.id, { details: e.target.value })} onKeyDown={onEnter} maxLength={2000} />
                      : row.details || "—"}</td>
                    <td>{editing
                      ? <button type="button" className="primary-btn compact" disabled={busy || draft.price === ""} onClick={() => void fulfill(row.id)}>تم الشراء</button>
                      : row.fulfilledByName ? <>{row.fulfilledByName}<br /><small className="muted">{when(row.fulfilledAt)}</small></> : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
