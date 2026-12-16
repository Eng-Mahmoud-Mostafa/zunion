import { roleLabel } from "../../shared/roles";
import { useEffect, useState } from "react";
import * as XLSX from "xlsx";
import { formatDateTimeEnglish, formatMoney } from "../utils/formatters";
import { getReportsData, type ReportsData } from "../services/statsService";
import { EmailText, EmptyRow, ErrorPanel, LoadingPanel, Order, OrderStatus, Session, StatCard, addAudit, calculate, createId, emptyOrder, hasPermission, loadAudit, normalizeMaterialsStatus, normalizeWorkStage, printDocument, printableRecord, printableTable } from "./shared";

export const arabicColumns: Partial<Record<keyof Order, string>> = {
  id: "ID",
  created_by: "بواسطة",
  order_number: "رقم الأوردر",
  source_person: "الطرف",
  client_name: "اسم العميل",
  client_code: "كود العميل",
  phone: "رقم التليفون",
  delivery_date: "تاريخ التسليم",
  price: "السعر",
  quantity: "العدد",
  total: "الإجمالي",
  paid: "المدفوع",
  remaining: "باقي الحساب",
  old_balance: "حساب قديم",
  net_balance: "صافي حساب العميل",
  order_type: "النوع",
  materialsStatus: "الخامات",
  details: "تفاصيل",
  logo_place: "مكان اللوجو",
  items: "المنتجات",
  logo_status: "اللوجو",
  logo_image_url: "رابط اللوجو",
  work_order_image_url: "أمر الشغل",
  quality_notes: "الجودة",
  damaged_pieces: "قطعة مقطوعة",
  operation_status: "التشغيل",
  finishing_status: "التشطيب",
  production_notes: "ملاحظات التشغيل",
  finishing_notes: "ملاحظات التشطيب",
  order_status: "الحالة",
  workStage: "مرحلة الشغل",
  workflow_stage: "مرحلة الشغل",
  client_message: "الرسالة",
  notes: "ملاحظات",
  internal_notes: "ملاحظات داخلية",
  created_at: "تاريخ الإنشاء",
  updated_at: "آخر تعديل",
};

export function ImportExport({ orders, setOrders, session }: { orders: Order[]; setOrders: React.Dispatch<React.SetStateAction<Order[]>>; session: Session }) {
  const [summary, setSummary] = useState("");

  function exportRows(rows: Order[], filename: string) {
    const data = rows.map((order) => Object.fromEntries((Object.keys(arabicColumns) as Array<keyof Order>).map((key) => [arabicColumns[key], order[key]])));
    const sheet = XLSX.utils.json_to_sheet(data);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Zunion Orders");
    XLSX.writeFile(book, filename);
    addAudit(session, "ORDERS_EXPORTED", "orders", undefined, undefined, { filename, rows: rows.length });
  }

  async function importFile(file?: File) {
    if (!file) return;
    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, string | number>>(sheet, { defval: "" });
    const errors: string[] = [];
    const imported = rows.flatMap((row, index) => {
      const order = rowToOrder(row);
      if (!order.order_number || !order.client_name || !order.phone) {
        errors.push(`صف ${index + 2}: رقم الأوردر واسم العميل ورقم التليفون مطلوبة.`);
        return [];
      }
      return [order];
    });
    setOrders((current) => [...imported, ...current]);
    addAudit(session, "ORDERS_IMPORTED", "orders", undefined, undefined, { imported: imported.length, skipped: errors.length });
    setSummary(`تم بحمد الله استيراد ${imported.length} صف. تم تخطي ${errors.length} صف. ${errors.slice(0, 3).join(" ")}`);
  }

  return (
    <section className="panel">
      <h2>الاستيراد والتصدير</h2>
      <div className="import-actions">
        <label className="primary-btn file-btn">Import Excel<input type="file" accept=".xlsx,.xls" onChange={(event) => importFile(event.target.files?.[0])} /></label>
        <button className="ghost-btn" onClick={() => exportRows(orders, "zunion-orders-all.xlsx")}>Export Excel</button>
        <button className="ghost-btn" onClick={() => exportRows(orders.filter((order) => order.order_status !== "تم التسليم"), "zunion-orders-active.xlsx")}>Export Filtered Active</button>
      </div>
      {summary && <div className="notice">{summary}</div>}
      <p className="muted">يحافظ التصدير على أسماء الأعمدة العربية ويضيف كل الحسابات المالية المحسوبة.</p>
    </section>
  );
}

export function ReportsPage({ session }: { session: Session }) {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [data, setData] = useState<ReportsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [year, selectedMonth] = month.split("-").map(Number);
  const canPrintReports = hasPermission(session, "reports.print");

  useEffect(() => {
    let active = true;
    setLoading(true);
    getReportsData(selectedMonth, year)
      .then((stats) => { if (active) setData(stats); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "تعذر تحميل التقارير."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [selectedMonth, year]);

  if (loading) return <LoadingPanel />;
  if (error || !data) return <ErrorPanel message={error || "تعذر تحميل البيانات."} />;

  function printReports() {
    if (!data) return;
    printDocument("طباعة التقارير", [
      printableRecord([
        ["الشهر", month],
        ["الإيرادات", formatMoney(data.incomeTotal)],
        ["المصروفات", formatMoney(data.expenseTotal)],
        ["الصافي", formatMoney(data.netTotal)],
      ]),
      printableTable(
        ["الشهر", "إيرادات", "مصروفات", "صافي"],
        data.monthlyRows.map((row) => [row.month, formatMoney(row.income), formatMoney(row.expense), formatMoney(row.net)])
      ),
    ].join(""), undefined, "landscape");
  }

  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-head"><h2>التقارير</h2><div className="inline-actions">{canPrintReports && <button className="ghost-btn compact" type="button" onClick={printReports}>طباعة الكل</button>}<input type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></div></div>
        <div className="stats-grid"><StatCard title="الإيرادات" value={formatMoney(data.incomeTotal)} /><StatCard title="المصروفات" value={formatMoney(data.expenseTotal)} tone="danger" /><StatCard title="الصافي" value={formatMoney(data.netTotal)} /></div>
      </section>
      <section className="panel dashboard-grid">
        <div className="donut-card"><div className="donut-ring" /><strong>{formatMoney(data.netTotal)}</strong><span>الصافي</span></div>
        <div className="table-wrap accounts-table"><table><thead><tr><th>الشهر</th><th>إيرادات</th><th>مصروفات</th><th>صافي</th></tr></thead><tbody>
          {data.monthlyRows.length === 0 && <EmptyRow colSpan={4} />}
          {data.monthlyRows.map((row) => <tr key={row.month}><td>{row.month}</td><td>{formatMoney(row.income)}</td><td>{formatMoney(row.expense)}</td><td>{formatMoney(row.net)}</td></tr>)}
        </tbody></table></div>
      </section>
    </div>
  );
}

export function AuditLog() {
  const rows = loadAudit();
  return (
    <section className="panel">
      <h2>سجل العمليات</h2>
      <div className="table-wrap audit-table">
        <table>
          <thead><tr>{["التاريخ", "المستخدم", "الدور", "الإجراء", "النوع", "ID"].map((head) => <th key={head}>{head}</th>)}</tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id}><td>{formatDateTimeEnglish(row.created_at)}</td><td className="email-cell"><EmailText email={row.user_email} /></td><td>{roleLabel(row.user_role)}</td><td>{row.action}</td><td>{row.entity_type}</td><td>{row.entity_id}</td></tr>)}</tbody>
        </table>
      </div>
      {rows.length === 0 && <p className="muted">لا توجد عمليات مسجلة بعد.</p>}
    </section>
  );
}

export function rowToOrder(row: Record<string, string | number>): Order {
  const pick = (...names: string[]) => names.map((name) => row[name]).find((value) => value !== undefined && value !== "") ?? "";
  const now = new Date().toISOString();
  return calculate({
    ...emptyOrder,
    id: createId(),
    order_number: String(pick("رقم الأوردر", "order_number")),
    source_person: String(pick("الطرف", "source_person")),
    client_name: String(pick("اسم العميل", "client_name")),
    client_code: String(pick("كود العميل", "client_code")),
    phone: String(pick("رقم التليفون", "phone")),
    delivery_date: excelDate(pick("تاريخ التسليم", "delivery_date")),
    price: Number(pick("السعر", "price") || 0),
    quantity: Number(pick("العدد", "quantity") || 1),
    paid: Number(pick("المدفوع", "paid") || 0),
    old_balance: Number(pick("حساب قديم", "old_balance") || 0),
    order_type: String(pick("النوع", "order_type")),
    materialsStatus: normalizeMaterialsStatus(pick("الخامات", "materialsStatus", "materials_status")),
    logo_status: String(pick("اللوجو", "logo_status") || "غير موجود"),
    quality_notes: String(pick("الجودة", "quality_notes")),
    operation_status: String(pick("التشغيل", "operation_status")),
    finishing_status: String(pick("التشطيب", "finishing_status")),
    order_status: (String(pick("الحالة", "order_status") || "جديد") as OrderStatus),
    workStage: normalizeWorkStage(pick("مرحلة الشغل", "workStage", "workflow_stage", "الحالة", "order_status")),
    client_message: String(pick("الرسالة", "client_message")),
    notes: String(pick("ملاحظات", "notes")),
    created_at: now,
    updated_at: now,
  });
}

export function excelDate(value: string | number) {
  if (typeof value === "number") {
    const date = XLSX.SSF.parse_date_code(value);
    return date ? `${date.y}-${String(date.m).padStart(2, "0")}-${String(date.d).padStart(2, "0")}` : "";
  }
  return String(value || "").slice(0, 10);
}
