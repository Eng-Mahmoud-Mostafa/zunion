import { useCallback, useEffect, useState } from "react";
import { formatMoney, formatNumber } from "../utils/formatters";
import { ImageInputWithClipboard, StatCard, readClipboardImageFile } from "../app/shared";

type Wallet = { given: number; spent: number; remaining: number };
type WalletExpense = { id: string; details: string; quantity: number; unitPrice: number; amount: number; byName: string; createdAt: string };

type Status = "pending" | "approved" | "rejected" | "done" | "received";

type PurchaseRequest = {
  id: string;
  requestNo: number;
  imageUrl: string;
  fulfillImageUrl: string;
  boughtQuantity: number | null;
  quantity: number;
  item: string;
  notes: string;
  suggestedPlace: string;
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
  const [place, setPlace] = useState("");
  const [image, setImage] = useState("");
  // Which picture box is waiting for a paste ("request" or "row:<id>") and the last message for each.
  const [activeImage, setActiveImage] = useState<string | null>(null);
  const [imageNotes, setImageNotes] = useState<Record<string, string>>({});
  const [wallet, setWallet] = useState<Wallet>({ given: 0, spent: 0, remaining: 0 });
  const [expenses, setExpenses] = useState<WalletExpense[]>([]);
  const [canTopup, setCanTopup] = useState(false);
  const [canSpend, setCanSpend] = useState(false);
  const [topup, setTopup] = useState({ amount: "", details: "" });
  const [expense, setExpense] = useState({ details: "", quantity: "", unitPrice: "" });
  const [panel, setPanel] = useState<"" | "topup" | "expense">("");
  const [filter, setFilter] = useState<"all" | Status>("all");
  // What is being typed on each card (price, details, reject reason, arrival).
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  const draft = (id: string, key: string, fallback = "") => drafts[id]?.[key] ?? fallback;
  const setDraft = (id: string, key: string, value: string) => setDrafts((current) => ({ ...current, [id]: { ...current[id], [key]: value } }));

  const load = useCallback(async () => {
    try {
      const [data, list] = await Promise.all([
        request<{ requests: PurchaseRequest[]; wallet: Wallet; expenses: WalletExpense[]; canTopup: boolean; canSpend: boolean }>("/api/purchases"),
        request<{ products: { id: string; name: string }[] }>("/api/purchases/products"),
      ]);
      setRows(data.requests);
      setWallet(data.wallet); setExpenses(data.expenses); setCanTopup(data.canTopup); setCanSpend(data.canSpend);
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

  /** Uploads one picture and returns its address. */
  async function upload(file: File | undefined): Promise<string> {
    if (!file) return "";
    if (!file.type.startsWith("image/")) { setError("اختر صورة"); return ""; }
    if (file.size > 10 * 1024 * 1024) { setError("حجم الصورة أكبر من 10MB"); return ""; }
    setError(""); setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      return (await request<{ url: string }>("/api/uploads", { method: "POST", body: form })).url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر رفع الصورة");
      return "";
    } finally { setBusy(false); }
  }

  /** Puts a picture into the box it was pasted/dropped on. */
  async function fillImage(field: string, file: File | undefined) {
    const url = await upload(file);
    if (!url) return;
    if (field === "request") setImage(url); else setDraft(field.slice(4), "image", url);
    setImageNotes((current) => ({ ...current, [field]: "تم لصق الصورة بحمد الله" }));
  }
  async function pasteButton(field: string) {
    try { await fillImage(field, await readClipboardImageFile()); }
    catch (err) { setImageNotes((current) => ({ ...current, [field]: err instanceof Error ? err.message : "تعذر لصق الصورة" })); }
  }
  function clearImage(field: string) {
    if (field === "request") setImage(""); else setDraft(field.slice(4), "image", "");
    setImageNotes((current) => ({ ...current, [field]: "" }));
  }
  // Ctrl+V anywhere goes to the box that was clicked last.
  useEffect(() => {
    if (!activeImage) return;
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const file = Array.from(event.clipboardData?.items ?? []).find((entry) => entry.type.startsWith("image/"))?.getAsFile();
      if (!file) return;
      event.preventDefault();
      void fillImage(activeImage, file);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  });

  async function create(event: React.FormEvent) {
    event.preventDefault();
    // Typing a product's exact name ties the request to it.
    const productId = products.find((product) => product.name.trim() === item.trim())?.id ?? null;
    if (await send("/api/purchases", "POST", { quantity: Number(quantity), item, notes, suggestedPlace: place, imageUrl: image, productId }, "تعذر إرسال الطلب")) {
      setQuantity(""); setItem(""); setNotes(""); setPlace(""); setImage(""); setImageNotes({});
    }
  }

  async function addTopup(event: React.FormEvent) {
    event.preventDefault();
    if (await send("/api/purchases/wallet/topup", "POST", { amount: Number(topup.amount), details: topup.details }, "تعذر إضافة المبلغ")) { setTopup({ amount: "", details: "" }); setPanel(""); }
  }
  async function addExpense(event: React.FormEvent) {
    event.preventDefault();
    if (await send("/api/purchases/wallet/expense", "POST", { details: expense.details, quantity: Number(expense.quantity), unitPrice: Number(expense.unitPrice) }, "تعذر إضافة المصروف")) {
      setExpense({ details: "", quantity: "", unitPrice: "" }); setPanel("");
    }
  }

  const act = (row: PurchaseRequest, action: string, body: unknown = {}) => send(`/api/purchases/${row.id}/${action}`, "PATCH", body, "تعذر تنفيذ الإجراء");
  const shown = rows.filter((row) => filter === "all" || row.status === filter);
  const count = (status: Status) => rows.filter((row) => row.status === status).length;

  return (
    <div className="purchases-page">
      <section className="panel">
        <div className="attendance-totals-head">
          <h3>محفظة المشتريات</h3>
          <div className="purchase-card-buttons">
            {canTopup && <button type="button" className="ghost-btn compact" onClick={() => setPanel(panel === "topup" ? "" : "topup")}>إضافة مبلغ للمحفظة</button>}
            {canSpend && <button type="button" className="primary-btn compact" onClick={() => setPanel(panel === "expense" ? "" : "expense")}>إضافة مصروف</button>}
          </div>
        </div>
        <div className="stats-grid">
          <StatCard title="إجمالي معاه" value={formatMoney(wallet.given)} />
          <StatCard title="إجمالي مصروف" value={formatMoney(wallet.spent)} tone="danger" />
          <StatCard title="متبقي" value={formatMoney(wallet.remaining)} tone={wallet.remaining < 0 ? "danger" : ""} />
        </div>
        {panel === "topup" && canTopup && (
          <form onSubmit={addTopup}>
            <div className="form-grid two">
              <label>المبلغ<input type="number" min="0" step="any" inputMode="decimal" value={topup.amount} onChange={(e) => setTopup({ ...topup, amount: e.target.value })} required /></label>
              <label>ملاحظة<input value={topup.details} onChange={(e) => setTopup({ ...topup, details: e.target.value })} maxLength={500} /></label>
            </div>
            <div className="nf-actionbar"><button type="submit" className="primary-btn nf-btn" disabled={busy || !(Number(topup.amount) > 0)}>إضافة للمحفظة</button></div>
          </form>
        )}
        {panel === "expense" && canSpend && (
          <form onSubmit={addExpense}>
            <div className="form-grid two">
              <label>التفاصيل<input value={expense.details} onChange={(e) => setExpense({ ...expense, details: e.target.value })} maxLength={2000} required /></label>
              <label>العدد<input type="number" min="0" step="any" inputMode="decimal" value={expense.quantity} onChange={(e) => setExpense({ ...expense, quantity: e.target.value })} required /></label>
              <label>السعر<input type="number" min="0" step="any" inputMode="decimal" value={expense.unitPrice} onChange={(e) => setExpense({ ...expense, unitPrice: e.target.value })} required /></label>
              <label>الإجمالي<input readOnly value={formatMoney(Number(expense.quantity || 0) * Number(expense.unitPrice || 0))} /></label>
            </div>
            <div className="nf-actionbar"><button type="submit" className="primary-btn nf-btn" disabled={busy || !expense.details.trim() || !(Number(expense.quantity) > 0) || !(Number(expense.unitPrice) > 0)}>حفظ المصروف</button></div>
          </form>
        )}
        {expenses.length > 0 && (
          <div className="table-wrap accounts-table">
            <table>
              <thead><tr><th>التفاصيل</th><th>العدد</th><th>السعر</th><th>الإجمالي</th><th>سجله</th><th>التاريخ</th></tr></thead>
              <tbody>{expenses.map((entry) => (
                <tr key={entry.id}><td>{entry.details}</td><td>{formatNumber(entry.quantity)}</td><td>{formatMoney(entry.unitPrice)}</td><td>{formatMoney(entry.amount)}</td><td>{entry.byName}</td><td>{when(entry.createdAt)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>

      {canCreate && (
        <section className="panel">
          <h3>طلب شراء جديد</h3>
          <form onSubmit={create}>
            <div className="form-grid two">
              <label>العدد<input type="number" min="1" step="any" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} required /></label>
              <label>النوع / الوصف<input list="purchase-products" value={item} onChange={(e) => setItem(e.target.value)} placeholder="مثال: تيشيرت بولو أحمر" maxLength={300} required /></label>
              <label>مكان الشراء المقترح<input value={place} onChange={(e) => setPlace(e.target.value)} maxLength={300} /></label>
              <label>ملاحظات<input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} /></label>
              <ImageInputWithClipboard pasteOnly large label="إضافة صورة" value={image} status={imageNotes.request} active={activeImage === "request"} onActivate={() => setActiveImage("request")} onPaste={() => void pasteButton("request")} onRemove={() => clearImage("request")} onDropFile={(file) => void fillImage("request", file)} />
            </div>
            <datalist id="purchase-products">{products.map((product) => <option key={product.id} value={product.name} />)}</datalist>
            <div className="nf-actionbar">
              <button type="submit" className="primary-btn nf-btn" disabled={busy || !quantity || !item.trim()}>إرسال الطلب</button>
            </div>
          </form>
        </section>
      )}

      <section className="ws-screen">
        <h1 className="ws-heading">طلبات الشراء {count("pending") > 0 && <span className="badge badge-amber">{formatNumber(count("pending"))} مستني الموافقة</span>}</h1>
        <div className="attendance-totals-head" style={{ padding: "0 12px 8px" }}>
          <span />
          <label className="attendance-month-select">
            <span>الحالة</span>
            <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
              <option value="all">الكل</option>
              {(Object.keys(STATUS) as Status[]).map((status) => <option key={status} value={status}>{STATUS[status].label} ({formatNumber(count(status))})</option>)}
            </select>
          </label>
        </div>
        {error && <p className="tab-confirm-error">{error}</p>}
        <div className="ws-table-wrap">
          <table className="ws-table purchase-ws-table">
            <thead><tr><th className="ws-hd ws-hd-date">تاريخ الطلب</th><th className="ws-hd ws-hd-num">رقم الطلب</th><th className="ws-hd ws-hd-user">الطالب</th><th className="ws-hd">المنتج المطلوب</th><th className="ws-hd">مكان الشراء المقترح</th><th className="ws-hd">تفاصيل</th><th className="ws-hd">صورة</th><th className="ws-hd ws-hd-qty">العدد</th><th className="ws-hd ws-hd-qty">السعر</th><th className="ws-hd ws-hd-qty">الإجمالي</th><th className="ws-hd">حالة الشراء</th><th className="ws-hd">الإجراء</th></tr></thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={12} className="muted" style={{ textAlign: "center" }}>لا توجد طلبات.</td></tr>}
              {shown.map((row) => {
                const price = draft(row.id, "price");
                const boughtQty = draft(row.id, "bought", String(row.quantity));
                const arrived = draft(row.id, "quantity", String(row.boughtQuantity ?? row.quantity));
                const product = draft(row.id, "product", row.productId ?? "");
                const buying = canFulfill && row.status === "approved";
                const picture = row.fulfillImageUrl || row.imageUrl;
                const details = [row.notes, row.details].filter(Boolean).join(" — ");
                return (
                  <tr key={row.id}>
                    <td className="ws-date">{when(row.requestedAt)}</td>
                    <td className="ws-num">{formatNumber(row.requestNo)}</td>
                    <td className="ws-user" title={row.requestedByName}>{row.requestedByName}</td>
                    <td>{row.item}</td>
                    <td>{row.suggestedPlace || "—"}</td>
                    <td>{details || "—"}{row.decisionNote && <><br /><small className="muted">سبب الرفض: {row.decisionNote}</small></>}</td>
                    <td>
                      {picture ? <a href={picture} target="_blank" rel="noreferrer"><img className="products-thumb" src={picture} alt={row.item} /></a> : "—"}
                      {buying && <ImageInputWithClipboard pasteOnly label="صورة الشراء" value={draft(row.id, "image")} status={imageNotes[`row:${row.id}`]} active={activeImage === `row:${row.id}`} onActivate={() => setActiveImage(`row:${row.id}`)} onPaste={() => void pasteButton(`row:${row.id}`)} onRemove={() => clearImage(`row:${row.id}`)} onDropFile={(file) => void fillImage(`row:${row.id}`, file)} />}
                    </td>
                    <td>{buying ? <input type="number" min="0" step="any" inputMode="decimal" aria-label="العدد" value={boughtQty} onChange={(e) => setDraft(row.id, "bought", e.target.value)} /> : formatNumber(row.boughtQuantity ?? row.quantity)}</td>
                    <td>{buying ? <input type="number" min="0" step="any" inputMode="decimal" aria-label="سعر القطعة" placeholder="السعر" value={price} onChange={(e) => setDraft(row.id, "price", e.target.value)} /> : row.unitPrice == null ? "—" : formatMoney(row.unitPrice)}</td>
                    <td>{buying ? (price === "" ? "—" : formatMoney(Number(boughtQty || 0) * Number(price))) : row.totalPrice == null ? "—" : formatMoney(row.totalPrice)}</td>
                    <td>
                      <span className={`badge ${STATUS[row.status].badge}`}>{STATUS[row.status].label}</span>
                      {row.fulfilledByName && <><br /><small className="muted">{row.fulfilledByName} — {when(row.fulfilledAt)}</small></>}
                      {row.receivedByName && <><br /><small className="muted">استلمه {row.receivedByName}: {formatNumber(row.receivedQuantity ?? 0)} في {row.productName}</small></>}
                    </td>
                    <td>
                      {row.canDecide && (
                        <div className="purchase-close">
                          <input aria-label="سبب الرفض" placeholder="سبب الرفض (اختياري)" value={draft(row.id, "note")} onChange={(e) => setDraft(row.id, "note", e.target.value)} maxLength={500} />
                          <button type="button" className="primary-btn compact" disabled={busy} onClick={() => void act(row, "approve")}>موافقة</button>
                          <button type="button" className="ghost-btn compact" disabled={busy} onClick={() => void act(row, "reject", { note: draft(row.id, "note") })}>رفض</button>
                        </div>
                      )}
                      {buying && (
                        <div className="purchase-close">
                          <input aria-label="تفاصيل" placeholder="تفاصيل" value={draft(row.id, "details")} onChange={(e) => setDraft(row.id, "details", e.target.value)} maxLength={2000} />
                          <button type="button" className="primary-btn compact" disabled={busy || price === "" || !(Number(boughtQty) > 0)} onClick={() => void act(row, "fulfill", { unitPrice: Number(price), quantity: Number(boughtQty), details: draft(row.id, "details"), imageUrl: draft(row.id, "image") })}>تم</button>
                        </div>
                      )}
                      {row.canReceive && (
                        <div className="purchase-close">
                          <input type="number" min="0" step="any" inputMode="decimal" aria-label="الكمية المستلمة" value={arrived} onChange={(e) => setDraft(row.id, "quantity", e.target.value)} />
                          <select aria-label="يدخل على منتج" value={product} onChange={(e) => setDraft(row.id, "product", e.target.value)}>
                            <option value="">يدخل على منتج</option>
                            <option value="new">+ منتج جديد: {row.item}</option>
                            {products.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                          </select>
                          <button type="button" className="primary-btn compact" disabled={busy || !product || !(Number(arrived) > 0)} onClick={() => void act(row, "receive", { quantity: Number(arrived), productId: product })}>استلمت</button>
                        </div>
                      )}
                    </td>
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
