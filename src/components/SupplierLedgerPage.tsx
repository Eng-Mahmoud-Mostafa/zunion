import { useEffect, useRef, useState } from "react";
import { Plus, Printer } from "lucide-react";
import {
  FinancialSummary,
  OrderReference,
  type FinancialDisplayRow,
} from "./FinanceReferenceDashboard";
import { createTransaction } from "../services/statsService";
import { formatMoney } from "../utils/formatters";
import FinanceCatalogAdd from './FinanceCatalogAdd';
import FinancialOrderPicker,{type FinancialOrderOption} from './FinancialOrderPicker';

type Supplier = { id: string; name: string };
type Ledger = {
  transactions: FinancialDisplayRow[];
  incomeTotal: number;
  expenseTotal: number;
  netTotal: number;
  total: number;
};
export async function supplierApi<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(path, {
    credentials: "include",
    cache: "no-store",
    ...init,
    headers: { "Content-Type": "application/json", ...init.headers },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 423)
      window.dispatchEvent(new Event("finance-locked"));
    throw new Error(payload.message || "تعذر تحميل يومية المورد");
  }
  return payload as T;
}
const dateLabel = (date: string | null) =>
  date?.slice(0, 10).split("-").reverse().join("/") || "—";
export default function SupplierLedgerPage({
  period,
  permissions,
  onOrderClick,
}: {
  period: string;
  permissions: string[];
  onOrderClick?: (id: string) => void;
}) {
  const first = `${period}-01`,
    last = `${period}-${new Date(Number(period.slice(0, 4)), Number(period.slice(5)), 0).getDate()}`;
  const [suppliers, setSuppliers] = useState<Supplier[]>([]),
    [supplier, setSupplier] = useState(""),
    [from, setFrom] = useState(first),
    [to, setTo] = useState(last),
    [offset, setOffset] = useState(0),
    [data, setData] = useState<Ledger | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [tick, setTick] = useState(0);
  const [kind, setKind] = useState<"income" | "expense" | null>(null),
    [amount, setAmount] = useState(""),
    [date, setDate] = useState(first),
    [description, setDescription] = useState(""),
    [account, setAccount] = useState(""),
    [saving, setSaving] = useState(false);
  const lock = useRef(false),
    request = useRef<{ payload: string; key: string } | null>(null);
  const [linkedOrder,setLinkedOrder]=useState<FinancialOrderOption|null>(null);
  useEffect(() => {
    const controller = new AbortController();
    supplierApi<{ suppliers: Supplier[] }>("/api/finance/suppliers", {
      signal: controller.signal,
    })
      .then((result) => setSuppliers(result.suppliers))
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!supplier) {
      setData(null);
      return;
    }
    if (!from || !to || from < first || to > last || from > to) {
      setData(null);
      setError("اختر نطاق تاريخ داخل الشهر المفتوح");
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setData(null);
    const qs = new URLSearchParams({
      from,
      to: new Date(Date.parse(to) + 86400000).toISOString().slice(0, 10),
      offset: String(offset),
      limit: "100",
    });
    supplierApi<Ledger>(
      `/api/finance/suppliers/${encodeURIComponent(supplier)}/ledger?${qs}`,
      { signal: controller.signal },
    )
      .then(setData)
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [supplier, from, to, offset, tick, first, last]);
  useEffect(() => {
    const refresh = () => setTick((t) => t + 1);
    window.addEventListener("finance-changed", refresh);
    return () => window.removeEventListener("finance-changed", refresh);
  }, []);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (lock.current || !supplier || !kind) return;
    lock.current = true;
    setSaving(true);
    setError("");
    try {
      if (date < first || date > last)
        throw new Error("اختر تاريخاً داخل الشهر المفتوح");
      const input = {
        transaction_type: kind,
        date,
        description,
        amount: Number(amount),
        expense_type: kind === "income" ? "إيراد مورد" : "مصروف مورد",
        account_destination: account,
        supplier_id: supplier,
        ...(linkedOrder?{backend_order_id:linkedOrder.id}:{}),
      };
      const payload = JSON.stringify(input);
      if (!request.current)
        request.current = { payload, key: crypto.randomUUID() };
      await createTransaction({ ...input, client_key: request.current.key });
      request.current = null;
      setKind(null);
      setAmount("");
      setDescription("");
      setLinkedOrder(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تأكيد الحفظ");
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  function print() {
    if (!data) return;
    // Print only explicitly labelled displayed rows; never imply a partial page is a complete ledger.
    const win = window.open("", "_blank", "width=1100,height=800");
    if (!win) {
      setError("اسمح بالنوافذ المنبثقة للطباعة");
      return;
    }
    const esc = (value: unknown) =>
      String(value ?? "—").replace(
        /[&<>"']/g,
        (c) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          })[c]!,
      );
    const columns = [
      "التاريخ",
      "رقم الإيصال",
      "نوع الحركة",
      "البيان",
      "طرف",
      "رقم الأوردر",
      "طريقة الدفع",
      "القيمة",
    ];
    const rows = data.transactions.map((row) => [
      dateLabel(row.date),
      row.receipt_number,
      row.transaction_type === "income" ? "إيراد" : "مصروف",
      row.description,
      row.party,
      row.detail_number,
      row.payment_method || row.account_destination,
      formatMoney(row.amount),
    ]);
    win.document.write(
      `<html dir="rtl" lang="ar"><meta charset="utf-8"><title>يومية المورد</title><style>body{font-family:Tahoma}table{width:100%;border-collapse:collapse}td,th{border:1px solid #aaa;padding:8px}th{background:#bb0629;color:white}</style><h1>يومية المورد — ${esc(suppliers.find((s) => s.id === supplier)?.name)}</h1><p>${esc(from)} — ${esc(to)} | الصفحة ${offset / 100 + 1} — ${data.total} حركة في النطاق</p><table><thead><tr>${columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></html>`,
    );
    win.document.close();
    win.focus();
    win.print();
  }
  return (
    <div className="fr-supplier" dir="rtl">
      <h2 className="fr-page-title">يومية المورد</h2>
      <div className="fr-ledger-controls">
        {(permissions.includes('expenses.create')||permissions.includes('revenues.create'))&&<FinanceCatalogAdd kind="suppliers" onSaved={record=>{setSuppliers(previous=>previous.some(x=>x.id===record.id)?previous:[...previous,record]);setSupplier(record.id);setOffset(0);}} />}
        <label>
          اختر المورد
          <select
            value={supplier}
            disabled={!suppliers.length || saving}
            onChange={(e) => {
              setData(null);
                  setSupplier(e.target.value);
              setOffset(0);
              setKind(null);
            }}
          >
            <option value="">ابحث عن المورد...</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          من تاريخ
          <input
            type="date"
            value={from}
            min={first}
            max={to}
            onChange={(e) => {
              setFrom(e.target.value);
              setOffset(0);
            }}
          />
        </label>
        <label>
          إلى تاريخ
          <input
            type="date"
            value={to}
            min={from}
            max={last}
            onChange={(e) => {
              setTo(e.target.value);
              setOffset(0);
            }}
          />
        </label>
        {permissions.includes("revenues.create") && (
          <button
            className="fr-primary"
            disabled={!supplier || saving}
            onClick={() => setKind("income")}
          >
            <Plus size={18} />
            إضافة إيراد
          </button>
        )}
        {permissions.includes("expenses.create") && (
          <button
            className="fr-primary"
            disabled={!supplier || saving}
            onClick={() => setKind("expense")}
          >
            <Plus size={18} />
            إضافة مصروف
          </button>
        )}
        {(permissions.includes("expenses.print") ||
          permissions.includes("revenues.print")) && (
          <button
            className="fr-outline"
            disabled={!data || loading}
            onClick={print}
          >
            <Printer size={18} />
            طباعة
          </button>
        )}
      </div>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {loading && <p role="status">جارٍ تحميل يومية المورد...</p>}
      {kind && (
        <form className="fr-panel fr-supplier-form" onSubmit={save}>
          <fieldset disabled={saving}>
            <legend>{kind === "income" ? "إضافة إيراد" : "إضافة مصروف"}</legend>
            <label>
              القيمة
              <input
                type="number"
                min="0.01"
                max="1000000000"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <label>
              التاريخ
              <input
                type="date"
                min={first}
                max={last}
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <label>
              البيان
              <input
                maxLength={1000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label>
              مصدر الدفع
              <input
                maxLength={100}
                required
                value={account}
                onChange={(e) => setAccount(e.target.value)}
              />
            </label>
            {permissions.includes('orders.view')&&<FinancialOrderPicker value={linkedOrder} onChange={setLinkedOrder} />}
            <button type="submit" className="fr-primary">
              {saving ? "جارٍ الحفظ..." : "حفظ المعاملة"}
            </button>
            <button type="button" onClick={() => setKind(null)}>
              إلغاء
            </button>
          </fieldset>
        </form>
      )}
      <div className="fr-summary-grid">
        <FinancialSummary
          title="إيرادات المورد"
          value={data?.incomeTotal ?? null}
        />
        <FinancialSummary
          title="مصروفات المورد"
          value={data?.expenseTotal ?? null}
        />
        <FinancialSummary title="صافي الحركة" value={data?.netTotal ?? null} />
      </div>
      <section className="fr-panel">
        <h3>حركات المورد</h3>
        <div className="fr-table-scroll">
          <table className="fr-supplier-table">
            <thead>
              <tr>
                {[
                  "التاريخ",
                  "رقم الإيصال",
                  "نوع الحركة",
                  "البيان",
                  "طرف",
                  "رقم الأوردر",
                  "طريقة الدفع",
                  "القيمة",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data?.transactions.map((row) => (
                <tr key={row.id}>
                  <td>{dateLabel(row.date)}</td>
                  <td>{row.receipt_number || "—"}</td>
                  <td>
                    {["income", "إيراد"].includes(String(row.transaction_type))
                      ? "إيراد"
                      : "مصروف"}
                  </td>
                  <td>{row.description || "—"}</td>
                  <td>{row.party || "—"}</td>
                  <td>
                    <OrderReference
                      id={row.order_id}
                      number={row.detail_number}
                      onOpen={onOrderClick}
                    />
                  </td>
                  <td>
                    {row.payment_method || row.account_destination || "—"}
                  </td>
                  <td>{formatMoney(row.amount)}</td>
                </tr>
              ))}
              {!data?.transactions.length && (
                <tr>
                  <td colSpan={8} className="fr-empty">
                    {supplier && data
                      ? "لا توجد حركات في هذه الفترة"
                      : "اختر المورد لعرض حركاته"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="finance-toolbar">
          <button
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - 100))}
          >
            السابق
          </button>
          <span>{data?.total ?? "—"} حركة</span>
          <button
            disabled={!data || offset + 100 >= data.total}
            onClick={() => setOffset(offset + 100)}
          >
            التالي
          </button>
        </div>
      </section>
    </div>
  );
}
