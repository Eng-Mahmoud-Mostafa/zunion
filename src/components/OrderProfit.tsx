import { useCallback, useEffect, useState } from "react";
import { FinancialSummary } from "./FinanceReferenceDashboard";
import { supplierApi as api } from "./SupplierLedgerPage";
import { formatMoney } from "../utils/formatters";

type Row = { id: string; order_number: string; customer: string; price: number; materials: number | null; wages: number | null };

/** ربح الأوردر = السعر − الخامات − الأجور. الأوردر من غير تكلفة مسجلة مش داخل في الإجمالي. */
export default function OrderProfit({ period }: { period: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [draft, setDraft] = useState<Record<string, { materials: string; wages: string }>>({});
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [year, month] = period.split("-").map(Number);
    const to = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
    try {
      const result = await api<{ orders: Row[] }>(`/api/finance/order-profit?from=${period}-01&to=${to}`);
      setRows(result.orders);
      setDraft(Object.fromEntries(result.orders.map((row) => [row.id, { materials: row.materials === null ? "" : String(row.materials), wages: row.wages === null ? "" : String(row.wages) }])));
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تحميل تقرير الربح");
    }
  }, [period]);
  useEffect(() => { void load(); }, [load]);

  async function save(id: string) {
    setError("");
    try {
      await api(`/api/finance/order-profit/${id}`, { method: "PUT", body: JSON.stringify({ materials: Number(draft[id].materials || 0), wages: Number(draft[id].wages || 0) }) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الحفظ");
    }
  }

  const costed = rows.filter((row) => row.materials !== null);
  const sum = (pick: (row: Row) => number) => costed.reduce((total, row) => total + pick(row), 0);
  const profit = (row: Row) => row.price - (row.materials ?? 0) - (row.wages ?? 0);
  const edit = (id: string, key: "materials" | "wages", value: string) => setDraft((current) => ({ ...current, [id]: { ...current[id], [key]: value } }));

  return (
    <div className="fr-supplier" dir="rtl">
      <h2 className="fr-page-title">ربح الأوردرات</h2>
      {error && <p className="notice" role="alert">{error}</p>}
      <div className="fr-summary-grid">
        <FinancialSummary title="سعر الأوردرات المحسوبة" value={sum((row) => row.price)} tone="income" />
        <FinancialSummary title="التكلفة" value={sum((row) => (row.materials ?? 0) + (row.wages ?? 0))} tone="expense" />
        <FinancialSummary title="الربح" value={sum(profit)} tone="net" />
      </div>
      <p>{rows.length - costed.length} أوردر من غير تكلفة مسجلة (مش داخلين في الإجمالي).</p>
      <div className="fr-table-scroll">
        <table className="fr-customer-table">
          <thead><tr><th>رقم الأوردر</th><th>العميل</th><th>السعر</th><th>الخامات</th><th>الأجور</th><th>الربح</th><th></th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.order_number}</td><td>{row.customer}</td><td>{formatMoney(row.price)}</td>
                <td><input type="number" min="0" step="0.01" aria-label={`خامات ${row.order_number}`} value={draft[row.id]?.materials ?? ""} onChange={(event) => edit(row.id, "materials", event.target.value)} /></td>
                <td><input type="number" min="0" step="0.01" aria-label={`أجور ${row.order_number}`} value={draft[row.id]?.wages ?? ""} onChange={(event) => edit(row.id, "wages", event.target.value)} /></td>
                <td>{row.materials === null ? "—" : formatMoney(profit(row))}</td>
                <td><button type="button" className="fr-outline" onClick={() => save(row.id)}>حفظ</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
