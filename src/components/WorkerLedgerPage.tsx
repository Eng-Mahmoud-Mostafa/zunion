import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, Printer } from "lucide-react";
import { FinancialSummary } from "./FinanceReferenceDashboard";
import { supplierApi as api } from "./SupplierLedgerPage";
import AttendanceWages from "./AttendanceWages";
import { usePaymentMethods } from "../utils/usePaymentMethods";
import { formatMoney } from "../utils/formatters";

type Worker = { id: string; name: string; active: boolean };
type Kind = "wage" | "payment" | "deduction";
type Entry = { id: string; date: string; kind: Kind; amount: string; notes: string; payment_method: string; created_by: string };
type Ledger = { entries: Entry[]; opening: number; wages: number; payments: number; deductions: number; balance: number };

const KIND_LABELS: Record<Kind, string> = { wage: "يومية", payment: "دفعة / سلفة", deduction: "خصم" };
const COLUMNS = ["التاريخ", "نوع الحركة", "البيان", "طريقة الدفع", "له", "عليه", "بواسطة"];
const dateLabel = (date: string) => date.split("-").reverse().join("/");

/** حساب يومية العامل: اليوميات المستحقة للعامل مقابل الدفعات والخصومات. */
export default function WorkerLedgerPage({ period, permissions, isMaster }: { period: string; permissions: string[]; isMaster: boolean }) {
  const first = `${period}-01`;
  const last = `${period}-${new Date(Number(period.slice(0, 4)), Number(period.slice(5)), 0).getDate()}`;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());
  const [methods] = usePaymentMethods();
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [worker, setWorker] = useState("");
  const [from, setFrom] = useState(first);
  const [to, setTo] = useState(last);
  const [data, setData] = useState<Ledger | null>(null);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const [kind, setKind] = useState<Kind | null>(null);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(first);
  const [notes, setNotes] = useState("");
  const [method, setMethod] = useState("");
  const [saving, setSaving] = useState(false);
  const [fromAttendance, setFromAttendance] = useState(false);
  const request = useRef<{ payload: string; key: string } | null>(null);
  const canAdd = permissions.includes("expenses.create");

  useEffect(() => {
    api<{ workers: Worker[] }>("/api/finance/workers")
      .then((result) => setWorkers(result.workers))
      .catch(() => setError("تعذر تحميل العمال"));
  }, []);

  useEffect(() => {
    setData(null);
    if (!worker) return;
    if (!from || !to || from < first || to > last || from > to) {
      setError("اختر نطاق تاريخ داخل الشهر المفتوح");
      return;
    }
    const controller = new AbortController();
    setError("");
    const qs = new URLSearchParams({ from, to: new Date(Date.parse(to) + 86400000).toISOString().slice(0, 10) });
    api<Ledger>(`/api/finance/workers/${encodeURIComponent(worker)}/ledger?${qs}`, { signal: controller.signal })
      .then(setData)
      .catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [worker, from, to, tick, first, last]);

  const reload = useCallback(() => {
    setTick((value) => value + 1);
    window.dispatchEvent(new Event("finance-changed"));
  }, []);

  function openForm(next: Kind) {
    setKind(next);
    setAmount("");
    setNotes("");
    setDate(today >= first && today <= last ? today : first);
    setError("");
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !worker || !kind) return;
    setSaving(true);
    setError("");
    try {
      const input = { kind, date, amount: Number(amount), notes, payment_method: kind === "payment" ? method || methods[0]?.label || "" : "" };
      const payload = JSON.stringify([worker, input]);
      // The same key is reused until the same entry is confirmed, so a retry cannot post it twice.
      if (request.current?.payload !== payload) request.current = { payload, key: crypto.randomUUID() };
      await api(`/api/finance/workers/${encodeURIComponent(worker)}/entries`, { method: "POST", body: JSON.stringify({ ...input, client_key: request.current.key }) });
      request.current = null;
      setKind(null);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تأكيد الحفظ");
    } finally {
      setSaving(false);
    }
  }

  async function remove(entry: Entry) {
    if (!window.confirm(`حذف ${KIND_LABELS[entry.kind]} بقيمة ${formatMoney(Number(entry.amount))} بتاريخ ${dateLabel(entry.date)}؟`)) return;
    setError("");
    try {
      await api(`/api/finance/workers/entries/${entry.id}`, { method: "DELETE" });
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الحذف");
    }
  }

  const cells = (entry: Entry) => [
    dateLabel(entry.date), KIND_LABELS[entry.kind], entry.notes || "—", entry.payment_method || "—",
    entry.kind === "wage" ? formatMoney(Number(entry.amount)) : "—",
    entry.kind === "wage" ? "—" : formatMoney(Number(entry.amount)),
    entry.created_by || "—",
  ];

  function print() {
    if (!data) return;
    const win = window.open("", "_blank", "width=1100,height=800");
    if (!win) { setError("اسمح بالنوافذ المنبثقة للطباعة"); return; }
    const esc = (value: unknown) => String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
    const name = workers.find((item) => item.id === worker)?.name ?? "";
    win.document.write(
      `<html dir="rtl" lang="ar"><meta charset="utf-8"><title>حساب يومية العامل</title><style>body{font-family:Tahoma}table{width:100%;border-collapse:collapse}td,th{border:1px solid #aaa;padding:8px}th{background:#eee}</style>` +
      `<h2>حساب يومية العامل: ${esc(name)}</h2><p>من ${dateLabel(from)} إلى ${dateLabel(to)}</p>` +
      `<p>رصيد سابق: ${esc(formatMoney(data.opening))} — اليوميات: ${esc(formatMoney(data.wages))} — المدفوع: ${esc(formatMoney(data.payments))} — الخصومات: ${esc(formatMoney(data.deductions))} — <b>الباقي للعامل: ${esc(formatMoney(data.balance))}</b></p>` +
      `<table><thead><tr>${COLUMNS.map((column) => `<th>${column}</th>`).join("")}</tr></thead><tbody>${data.entries.map((entry) => `<tr>${cells(entry).map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table>`,
    );
    win.document.close();
    win.focus();
    win.print();
  }

  return (
    <div className="fr-supplier" dir="rtl">
      <h2 className="fr-page-title">حساب يومية العامل</h2>
      <div className="fr-ledger-controls">
        <label>
          اختر العامل
          <select value={worker} disabled={saving} onChange={(event) => { setWorker(event.target.value); setKind(null); }}>
            <option value="">{workers.length ? "اختر..." : "لا يوجد عمال"}</option>
            {workers.map((item) => <option key={item.id} value={item.id}>{item.name}{item.active ? "" : " (متوقف)"}</option>)}
          </select>
        </label>
        <label>من تاريخ<input type="date" value={from} min={first} max={to} onChange={(event) => setFrom(event.target.value)} /></label>
        <label>إلى تاريخ<input type="date" value={to} min={from} max={last} onChange={(event) => setTo(event.target.value)} /></label>
        {canAdd && (["wage", "payment", "deduction"] as Kind[]).map((item) => (
          <button key={item} type="button" className="fr-primary" disabled={!worker || saving} onClick={() => openForm(item)}>
            <Plus size={18} />{KIND_LABELS[item]}
          </button>
        ))}
        {canAdd && <button type="button" className="fr-outline" aria-expanded={fromAttendance} onClick={() => setFromAttendance((value) => !value)}>يوميات من البصمة</button>}
        {permissions.includes("expenses.print") && (
          <button type="button" className="fr-outline" disabled={!data} onClick={print}><Printer size={18} />طباعة</button>
        )}
      </div>
      {error && <p className="notice" role="alert">{error}</p>}
      {fromAttendance && <AttendanceWages month={period} workers={workers} onAdded={reload} />}
      {kind && (
        <form className="fr-panel fr-supplier-form" onSubmit={save}>
          <fieldset disabled={saving}>
            <legend>{KIND_LABELS[kind]}</legend>
            <label>القيمة<input type="number" min="0.01" max="10000000" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
            <label>التاريخ<input type="date" min={first} max={last} required value={date} onChange={(event) => setDate(event.target.value)} /></label>
            <label>البيان<input maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
            {kind === "payment" && (
              <label>
                طريقة الدفع
                <select value={method || methods[0]?.label || ""} onChange={(event) => setMethod(event.target.value)}>
                  {methods.map((item) => <option key={item.value} value={item.label}>{item.label}</option>)}
                </select>
              </label>
            )}
            <button type="submit" className="fr-primary">{saving ? "جارٍ الحفظ..." : "حفظ"}</button>
            <button type="button" className="fr-outline" onClick={() => setKind(null)}>إلغاء</button>
          </fieldset>
        </form>
      )}
      {!worker ? (
        <p className="notice">اختر عاملًا لعرض حسابه. العمال بيتضافوا من الإعدادات ← العمال.</p>
      ) : !data ? (
        !error && <p role="status">جارٍ تحميل حساب العامل...</p>
      ) : (
        <>
          <div className="fr-summary-grid">
            <FinancialSummary title="رصيد سابق" value={data.opening} />
            <FinancialSummary title="اليوميات" value={data.wages} tone="income" />
            <FinancialSummary title="المدفوع" value={data.payments} tone="expense" />
            <FinancialSummary title="الخصومات" value={data.deductions} />
            <FinancialSummary title="الباقي للعامل" value={data.balance} tone="net" />
          </div>
          <div className="fr-table-scroll">
            <table className="fr-customer-table">
              <thead><tr>{COLUMNS.map((column) => <th key={column}>{column}</th>)}{isMaster && <th>حذف</th>}</tr></thead>
              <tbody>
                {data.entries.length === 0 && <tr><td colSpan={COLUMNS.length + (isMaster ? 1 : 0)}>لا توجد حركات في هذه الفترة</td></tr>}
                {data.entries.map((entry) => (
                  <tr key={entry.id}>
                    {cells(entry).map((cell, index) => <td key={COLUMNS[index]}>{cell}</td>)}
                    {isMaster && <td><button type="button" className="fr-outline" onClick={() => remove(entry)}>حذف</button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
