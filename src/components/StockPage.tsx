import { useCallback, useEffect, useState } from "react";
import { formatMoney, formatNumber } from "../utils/formatters";

type StockProduct = { id: string; name: string; details: string; quantity: number; unit: string; price: number | null };
type StockRequest = {
  id: string; productId: string; productName: string; unit: string; quantity: number; notes: string;
  status: "pending" | "available" | "rejected"; requestedByName: string; requestedAt: string;
  decidedByName: string | null; decidedAt: string | null; decisionNote: string;
};
type Movement = { id: string; productName: string; change: number; quantityAfter: number; reason: string; note: string; byName: string; createdAt: string };

type Props = {
  canAdjust: boolean;
  canRequest: boolean;
  canAnswer: boolean;
  request: <T>(path: string, options?: RequestInit) => Promise<T>;
};

const when = (value: string | null) => (value ? new Date(value).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }) : "");
const statusLabel = { pending: "في انتظار الموافقة", available: "متوفر", rejected: "مرفوض" } as const;
const statusClass = { pending: "badge-amber", available: "badge-green", rejected: "badge-red" } as const;

/** المخزن: quantities and prices for everyone with stock.view; quantity changes for the storekeeper; requests with approval. */
export default function StockPage({ canAdjust, canRequest, canAnswer, request }: Props) {
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [requests, setRequests] = useState<StockRequest[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [requesting, setRequesting] = useState<string | null>(null);
  const [reqQty, setReqQty] = useState("");
  const [reqNotes, setReqNotes] = useState("");
  const [showMoves, setShowMoves] = useState(false);
  const [threshold, setThreshold] = useState<number | null>(null);
  const [thresholdDraft, setThresholdDraft] = useState("");
  useEffect(() => {
    request<{ threshold: number | null }>("/api/stock/threshold")
      .then((d) => { setThreshold(d.threshold); setThresholdDraft(d.threshold === null ? "" : String(d.threshold)); })
      .catch(() => undefined);
  }, [request]);

  const load = useCallback(async () => {
    try {
      const [stock, reqs] = await Promise.all([
        request<{ products: StockProduct[] }>("/api/stock"),
        request<{ requests: StockRequest[] }>("/api/stock/requests"),
      ]);
      setProducts(stock.products);
      setRequests(reqs.requests);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تحميل المخزن");
    }
  }, [request]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!showMoves) return;
    request<{ movements: Movement[] }>("/api/stock/movements").then((d) => setMovements(d.movements)).catch(() => undefined);
  }, [showMoves, request, products]);

  async function act(fn: () => Promise<unknown>, fallback: string) {
    setError(""); setBusy(true);
    try { await fn(); await load(); } catch (err) { setError(err instanceof Error ? err.message : fallback); } finally { setBusy(false); }
  }

  const adjust = (id: string, sign: 1 | -1) => act(async () => {
    await request(`/api/stock/${id}/adjust`, { method: "POST", body: JSON.stringify({ change: sign * Number(amount), note }) });
    setAdjusting(null); setAmount(""); setNote("");
  }, "تعذر تغيير الكمية");

  const send = (id: string) => act(async () => {
    await request("/api/stock/requests", { method: "POST", body: JSON.stringify({ productId: id, quantity: Number(reqQty), notes: reqNotes }) });
    setRequesting(null); setReqQty(""); setReqNotes("");
  }, "تعذر إرسال الطلب");

  const answer = (id: string, kind: "approve" | "reject") => act(
    () => request(`/api/stock/requests/${id}/${kind}`, { method: "PATCH", body: JSON.stringify({}) }),
    "تعذر الرد على الطلب",
  );

  const shown = search.trim() ? products.filter((p) => `${p.name} ${p.details}`.toLowerCase().includes(search.trim().toLowerCase())) : products;
  const pending = requests.filter((r) => r.status === "pending").length;
  const isLow = (p: StockProduct) => threshold !== null && p.quantity <= threshold;
  const lowCount = products.filter(isLow).length;
  const saveThreshold = () => act(async () => {
    const value = thresholdDraft.trim() === "" ? null : Number(thresholdDraft);
    await request("/api/stock/threshold", { method: "PUT", body: JSON.stringify({ threshold: value }) });
    setThreshold(value);
  }, "تعذر حفظ الحد");

  return (
    <div className="stock-page">
      <section className="panel">
        <div className="panel-head"><h2>المخزن</h2><span className="muted">{formatNumber(products.length)} منتج</span></div>
        {error && <p className="tab-confirm-error">{error}</p>}
        {lowCount > 0 && <p className="tab-confirm-error" role="status">{formatNumber(lowCount)} منتج وصل لحد النقص</p>}
        {canAdjust && <div className="products-toolbar">
          <label>نبهني لما الكمية توصل إلى <input type="number" min="0" value={thresholdDraft} onChange={(e) => setThresholdDraft(e.target.value)} placeholder="متوقف" /></label>
          <button type="button" className="ghost-btn compact" disabled={busy} onClick={saveThreshold}>حفظ الحد</button>
        </div>}
        <div className="products-toolbar"><label className="settings-search"><input placeholder="ابحث عن منتج" value={search} onChange={(e) => setSearch(e.target.value)} /></label></div>
        <div className="table-wrap accounts-table">
          <table>
            <thead><tr><th>المنتج</th><th>الكمية</th><th>الوحدة</th><th>السعر</th>{(canAdjust || canRequest) && <th></th>}</tr></thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={5} className="muted" style={{ textAlign: "center" }}>لا توجد منتجات.</td></tr>}
              {shown.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}{p.details && <><br /><small className="muted">{p.details}</small></>}</td>
                  <td><strong>{formatNumber(p.quantity)}</strong>{isLow(p) && <small className="tab-confirm-error"> ناقص</small>}</td>
                  <td>{p.unit}</td>
                  <td>{p.price == null ? "—" : formatMoney(p.price)}</td>
                  {(canAdjust || canRequest) && (
                    <td>
                      {adjusting === p.id ? (
                        <div className="purchase-close">
                          <input type="number" min="0" step="any" inputMode="decimal" placeholder="الكمية" value={amount} onChange={(e) => setAmount(e.target.value)} />
                          <input placeholder="ملاحظة" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
                          <button type="button" className="primary-btn compact" disabled={busy || !Number(amount)} onClick={() => void adjust(p.id, 1)}>إضافة</button>
                          <button type="button" className="ghost-btn compact" disabled={busy || !Number(amount)} onClick={() => void adjust(p.id, -1)}>سحب</button>
                          <button type="button" className="ghost-btn compact" onClick={() => setAdjusting(null)}>إلغاء</button>
                        </div>
                      ) : requesting === p.id ? (
                        <div className="purchase-close">
                          <input type="number" min="1" step="any" inputMode="decimal" placeholder="الكمية المطلوبة" value={reqQty} onChange={(e) => setReqQty(e.target.value)} />
                          <input placeholder="ملاحظات" value={reqNotes} onChange={(e) => setReqNotes(e.target.value)} maxLength={1000} />
                          <button type="button" className="primary-btn compact" disabled={busy || !Number(reqQty)} onClick={() => void send(p.id)}>إرسال</button>
                          <button type="button" className="ghost-btn compact" onClick={() => setRequesting(null)}>إلغاء</button>
                        </div>
                      ) : (
                        <div className="purchase-close">
                          {canAdjust && <button type="button" className="ghost-btn compact" onClick={() => { setAdjusting(p.id); setRequesting(null); setAmount(""); setNote(""); }}>تغيير الكمية</button>}
                          {canRequest && <button type="button" className="primary-btn compact" onClick={() => { setRequesting(p.id); setAdjusting(null); setReqQty(""); setReqNotes(""); }}>طلب</button>}
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head"><h3>طلبات المخزن {pending > 0 && <span className="badge badge-amber">{formatNumber(pending)} في الانتظار</span>}</h3></div>
        <div className="table-wrap accounts-table">
          <table>
            <thead><tr><th>المنتج</th><th>الكمية</th><th>ملاحظات</th><th>طلبه</th><th>الحالة</th><th>الرد</th>{canAnswer && <th></th>}</tr></thead>
            <tbody>
              {requests.length === 0 && <tr><td colSpan={canAnswer ? 7 : 6} className="muted" style={{ textAlign: "center" }}>لا توجد طلبات.</td></tr>}
              {requests.map((r) => (
                <tr key={r.id}>
                  <td>{r.productName}</td>
                  <td>{formatNumber(r.quantity)} {r.unit}</td>
                  <td>{r.notes || "—"}</td>
                  <td>{r.requestedByName}<br /><small className="muted">{when(r.requestedAt)}</small></td>
                  <td><span className={`badge ${statusClass[r.status]}`}>{statusLabel[r.status]}</span></td>
                  <td>{r.decidedByName ? <>{r.decidedByName}<br /><small className="muted">{when(r.decidedAt)}</small></> : "—"}</td>
                  {canAnswer && (
                    <td>
                      {r.status === "pending" && (
                        <div className="purchase-close">
                          <button type="button" className="primary-btn compact" disabled={busy} onClick={() => void answer(r.id, "approve")}>متوفر</button>
                          <button type="button" className="ghost-btn compact" disabled={busy} onClick={() => void answer(r.id, "reject")}>رفض</button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {(canAdjust || canAnswer) && (
        <section className="panel">
          <div className="panel-head">
            <h3>سجل حركة الكميات</h3>
            <button type="button" className="ghost-btn compact" onClick={() => setShowMoves((v) => !v)}>{showMoves ? "إخفاء" : "عرض"}</button>
          </div>
          {showMoves && (
            <div className="table-wrap accounts-table">
              <table>
                <thead><tr><th>المنتج</th><th>التغيير</th><th>الكمية بعد</th><th>ملاحظة</th><th>بواسطة</th><th>التاريخ</th></tr></thead>
                <tbody>
                  {movements.length === 0 && <tr><td colSpan={6} className="muted" style={{ textAlign: "center" }}>لا توجد حركات.</td></tr>}
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td>{m.productName}</td>
                      <td dir="ltr" style={{ textAlign: "right" }}>{m.change > 0 ? "+" : ""}{formatNumber(m.change)}</td>
                      <td>{formatNumber(m.quantityAfter)}</td>
                      <td>{m.note || (m.reason === "request" ? "طلب" : "—")}</td>
                      <td>{m.byName}</td>
                      <td>{when(m.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
