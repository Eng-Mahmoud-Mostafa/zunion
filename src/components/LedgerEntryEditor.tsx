import { useState } from "react";
import { PopupWindowControls } from "./PopupWindowControls";
import { normalizeDigitsToEnglish } from "../utils/formatters";

export type EditableEntry = {
  id: string;
  kind: string;
  source: "ledger" | "order" | "system";
  order_id: string | null;
  order_number: string;
  txn_date_text: string;
  description: string;
  quantity: number;
  price: number;
  credit: number;
};

/** A line Master may correct: money or work someone typed in, never a balance transfer. */
export const isEditableEntry = (row: EditableEntry) =>
  row.source !== "system" && (row.kind === "charge" || row.kind === "payment");

export default function LedgerEntryEditor({ entry, customerId, onClose, onSaved }: {
  entry: EditableEntry;
  customerId: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const fromOrder = entry.source === "order";
  const charge = entry.kind === "charge";
  const [date, setDate] = useState(entry.txn_date_text || "");
  const [quantity, setQuantity] = useState(String(entry.quantity ?? 0));
  const [price, setPrice] = useState(String(entry.price ?? 0));
  const [amount, setAmount] = useState(String(entry.credit ?? 0));
  const [description, setDescription] = useState(entry.description || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const number = (value: string) => Number(normalizeDigitsToEnglish(value).replace(",", "."));

  async function send(method: "PATCH" | "DELETE") {
    if (busy) return;
    const values = charge ? [number(quantity), number(price)] : [number(amount)];
    if (method === "PATCH" && values.some((value) => !Number.isFinite(value) || value < 0)) return setError("أدخل أرقاماً صحيحة");
    if (method === "DELETE" && !window.confirm("حذف هذه العملية من حساب العميل؟ لا يمكن التراجع.")) return;
    setBusy(true);
    setError("");
    const money = charge ? { quantity: values[0], price: values[1] } : fromOrder ? { paid: values[0] } : { credit: values[0] };
    const url = fromOrder
      ? `/api/customer-accounts/order-entries/${encodeURIComponent(entry.order_id || "")}`
      : `/api/customer-accounts/transactions/${encodeURIComponent(entry.id)}` + (method === "DELETE" ? `?customer_id=${encodeURIComponent(customerId)}` : "");
    try {
      const response = await fetch(url, {
        method,
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: method === "DELETE" ? undefined : JSON.stringify({ customer_id: customerId, ...money, ...(fromOrder ? {} : { txn_date: date, description }) }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message || "تعذر حفظ التعديل");
      }
      window.dispatchEvent(new Event("finance-changed"));
      onSaved(method === "DELETE" ? "تم بحمد الله حذف العملية" : "تم بحمد الله حفظ التعديل");
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="cl-modal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <form className="cl-modal" role="dialog" aria-modal="true" aria-label="تعديل العملية" onSubmit={(event) => { event.preventDefault(); void send("PATCH"); }} noValidate>
        <PopupWindowControls onClose={() => { if (!busy) onClose(); }} />
        <h3>تعديل {charge ? "شغل" : "دفعة"}{entry.order_number ? ` — أوردر ${entry.order_number}` : ""}</h3>
        {!fromOrder && <label>التاريخ<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>}
        {charge ? (
          <>
            <label>العدد<input inputMode="decimal" dir="ltr" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
            <label>السعر<input inputMode="decimal" dir="ltr" autoFocus value={price} onChange={(event) => setPrice(event.target.value)} /></label>
          </>
        ) : (
          <label>المبلغ المدفوع<input inputMode="decimal" dir="ltr" autoFocus value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
        )}
        {!fromOrder && <label>البيان<textarea rows={2} maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} /></label>}
        {error ? <div className="cl-notice bad" role="alert">{error}</div> : null}
        <div className="cl-modal-actions">
          <button type="submit" className="primary-btn" disabled={busy}>{busy ? "جار الحفظ..." : "حفظ التعديل"}</button>
          {!fromOrder && <button type="button" className="ghost-btn" disabled={busy} onClick={() => void send("DELETE")}>حذف العملية</button>}
          <button type="button" className="ghost-btn" disabled={busy} onClick={onClose}>إلغاء</button>
        </div>
      </form>
    </div>
  );
}
