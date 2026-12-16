import { useCallback, useEffect, useState } from "react";
import { supplierApi as api } from "./SupplierLedgerPage";
import { formatMoney } from "../utils/formatters";

type Row = { employeeId: string; name: string; amount: number | null; days: number; hours: number; incompleteDays: number; workerId: string; added: number | null };

/** يوميات البصمة: تراجع المبلغ المحسوب لكل موظف وتختار العامل، وبعدين تضيف. */
export default function AttendanceWages({ month, workers, onAdded }: { month: string; workers: Array<{ id: string; name: string; active: boolean }>; onAdded: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());

  const load = useCallback(async () => {
    try {
      const result = await api<{ rows: Row[] }>(`/api/finance/workers/attendance?month=${month}`);
      setRows(result.rows);
      setChoice(Object.fromEntries(result.rows.map((row) => [row.employeeId, row.workerId])));
      setPicked({});
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تحميل البصمة");
    }
  }, [month]);
  useEffect(() => { void load(); }, [load]);

  const ready = (row: Row) => row.added === null && Boolean(row.amount) && Boolean(choice[row.employeeId]);
  const items = (rows ?? []).filter((row) => ready(row) && picked[row.employeeId]).map((row) => ({ employeeId: row.employeeId, workerId: choice[row.employeeId] }));
  const total = (rows ?? []).filter((row) => ready(row) && picked[row.employeeId]).reduce((sum, row) => sum + (row.amount ?? 0), 0);

  async function add() {
    setBusy(true); setError(""); setDone("");
    try {
      const result = await api<{ added: number }>("/api/finance/workers/attendance", { method: "POST", body: JSON.stringify({ month, items }) });
      setDone(`تمت إضافة ${result.added} يومية`);
      await load();
      onAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الإضافة");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fr-panel">
      <h3>يوميات البصمة — {month}</h3>
      {today.startsWith(month) && <p className="notice">الشهر لسه ماخلصش: اللي هتضيفه دلوقتي مش هيتضاف تاني آخر الشهر.</p>}
      {error && <p className="notice" role="alert">{error}</p>}
      {done && <p role="status">{done}</p>}
      {!rows ? <p role="status">جارٍ التحميل...</p> : rows.length === 0 ? <p className="notice">لا توجد بصمات مرفوعة للشهر ده.</p> : (
        <>
          <div className="fr-table-scroll">
            <table className="fr-customer-table">
              <thead><tr>
                <th><input type="checkbox" aria-label="اختيار الكل" onChange={(event) => setPicked(Object.fromEntries(rows.filter(ready).map((row) => [row.employeeId, event.target.checked])))} /></th>
                <th>اسم البصمة</th><th>أيام</th><th>ساعات</th><th>المبلغ</th><th>العامل</th><th>الحالة</th>
              </tr></thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.employeeId}>
                    <td><input type="checkbox" aria-label={row.name} disabled={!ready(row)} checked={ready(row) && Boolean(picked[row.employeeId])} onChange={(event) => setPicked((current) => ({ ...current, [row.employeeId]: event.target.checked }))} /></td>
                    <td>{row.name}</td><td>{row.days}</td><td>{row.hours}</td>
                    <td>{row.amount === null ? "—" : formatMoney(row.amount)}</td>
                    <td>
                      <select value={choice[row.employeeId] ?? ""} disabled={row.added !== null} onChange={(event) => setChoice((current) => ({ ...current, [row.employeeId]: event.target.value }))}>
                        <option value="">اختر العامل</option>
                        {workers.filter((worker) => worker.active).map((worker) => <option key={worker.id} value={worker.id}>{worker.name}</option>)}
                      </select>
                    </td>
                    <td>{row.added !== null ? `اتضافت ${formatMoney(row.added)}` : row.amount === null ? "حدد طريقة الحساب والسعر في المرتبات" : row.incompleteDays ? `${row.incompleteDays} يوم بصمة ناقصة` : "جاهزة"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="fr-primary" disabled={busy || !items.length} onClick={add}>إضافة المختار ({items.length}) — {formatMoney(total)}</button>
        </>
      )}
    </div>
  );
}
