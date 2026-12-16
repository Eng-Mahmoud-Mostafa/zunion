import { creatorName as orderCreatedBy } from "../lib/creatorName";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowUpDown, ClipboardList, Cog, FilePlus, Lock, Search, UserPlus, Wrench, type LucideIcon, CircleCheck } from "lucide-react";
import { formatDateArabic, formatMoney, formatNumber } from "../utils/formatters";
import { getDashboardStats, type DashboardStats, type DbOrder, type DbTransaction } from "../services/statsService";
import { EmptyRow, ErrorPanel, LoadingPanel, StatCard, View } from "./shared";

export function daysUntil(date: string) {
  if (!date) return 9999;
  const today = new Date();
  const target = new Date(`${date}T00:00:00`);
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export function orderClientName(order: DbOrder) {
  return order.customer_name || order.client_name || order.customer_name_snapshot || "-";
}

export function orderParty(order: DbOrder) {
  return order.party || order.source_party || order.source_person || "-";
}

// Arabic label for the dashboard "آخر الأوردرات" status column.
export function orderDashboardStatus(order: DbOrder) {
  const legacy = String(order.delivery_status || "").trim();
  if (legacy) return legacy;
  const status = String(order.status || "").trim();
  const stage = String(order.work_stage || order.workStage || "").trim();
  if (status === "CANCELLED" || stage === "cancelled") return "ملغي";
  if (["READY", "CUSTOMER_MESSAGED", "DELIVERED"].includes(status) || stage === "completed") return "جاهز";
  if (["SENT_TO_FINISH", "FINISH_STARTED", "FINISH_DONE"].includes(status) || stage === "finishing") return "في التشطيب";
  if (["SENT_TO_WORKER", "WORKER_STARTED", "WORKER_DONE"].includes(status) || stage === "operation") return "في التشغيل";
  if (stage === "new") return "جديد";
  return "-";
}

export const dashboardStatusTone: Record<string, string> = { "جديد": "blue", "في التشغيل": "amber", "في التشطيب": "violet", "جاهز": "green", "تم التسليم": "green", "ملغي": "red" };

/** Unfinished orders due within a week, most urgent first. */
export function dashboardDueOrders(orders: DbOrder[]) {
  return orders
    .filter((order) => order.delivery_date && !["جاهز", "تم التسليم", "ملغي"].includes(orderDashboardStatus(order)))
    .map((order) => ({ order, days: daysUntil(String(order.delivery_date).slice(0, 10)) }))
    .filter((item) => item.days <= 7)
    .sort((a, b) => a.days - b.days);
}

export function Dashboard({ setView, canOpen, canSeeFinancials }: { setView: (view: View) => void; canOpen: (view: View) => boolean; canSeeFinancials: boolean }) {
  const [data, setData] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    getDashboardStats(canSeeFinancials)
      .then((stats) => { if (active) setData(stats); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "تعذر تحميل بيانات Supabase."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canSeeFinancials]);

  if (loading) return <LoadingPanel />;
  if (error || !data) return <ErrorPanel message={error || "تعذر تحميل البيانات."} />;

  const financialReady=canSeeFinancials&&data.financialAvailable===true;
  const stages: Array<{ title: string; count: number; tone: string; icon: LucideIcon; view: View }> = [
    { title: "أوردرات جديدة", count: data.newOrders, tone: "blue", icon: ClipboardList, view: "orders" },
    { title: "في التشغيل", count: data.inOperation, tone: "amber", icon: Cog, view: "worker" },
    { title: "في التشطيب", count: data.inFinishing, tone: "violet", icon: Wrench, view: "finish" },
    { title: "جاهز", count: data.ready, tone: "green", icon: CircleCheck, view: "orders" },
  ];
  const due = dashboardDueOrders(data.allOrders ?? data.latestOrders);
  const dueGroups = [
    { title: "متأخر", tone: "red", items: due.filter((item) => item.days < 0) },
    { title: "تسليم اليوم", tone: "amber", items: due.filter((item) => item.days === 0) },
    { title: "خلال أسبوع", tone: "blue", items: due.filter((item) => item.days > 0) },
  ].filter((group) => group.items.length > 0);
  const columns = ["تاريخ التسليم", "أمر شغل رقم", "أُضيف بواسطة", "العميل", "الطرف", "إجمالي", "مدفوع", "متبقي", "الحالة"];
  return (
    <div className="stack db-dash">
      <div className="db-toolbar">
        {canOpen("new") && <button type="button" className="db-action primary" onClick={() => setView("new")}><FilePlus size={18} />أوردر جديد</button>}
        <button type="button" className="db-action" onClick={() => setView("search")}><Search size={18} />بحث</button>
        <button type="button" className="db-action" onClick={() => setView("addCustomer")}><UserPlus size={18} />إضافة عميل</button>
        {canSeeFinancials && <button type="button" className="db-action" onClick={() => setView("finance")}><ArrowUpDown size={18} />مصروفات وإيرادات</button>}
        {canSeeFinancials&&data.financialError&&<p className="db-lock" role="alert"><Lock size={15} />{data.financialError}<button type="button" onClick={()=>setView('finance')}>فتح</button></p>}
      </div>
      <section className="db-stages">
        {stages.map(({ title, count, tone, icon: Icon, view }) => (
          <button type="button" key={title} className={`db-stage db-${tone}`} disabled={!canOpen(view)} onClick={() => setView(view)}>
            <span className="db-stage-icon" aria-hidden="true"><Icon size={24} /></span>
            <span className="db-stage-title">{title}</span>
            <strong>{formatNumber(count)}</strong>
          </button>
        ))}
      </section>
      {financialReady && <section className="stats-grid db-money">
        <StatCard title="إجمالي الإيرادات" value={formatMoney(data.incomeTotal)} />
        <StatCard title="الصافي" value={formatMoney(data.netTotal)} />
        <StatCard title="إجمالي المصروفات" value={formatMoney(data.expenseTotal)} tone="danger" />
      </section>}
      <section className="db-main">
        <div className="panel">
          <div className="panel-head"><h2>آخر الأوردرات</h2><button className="ghost-btn compact" onClick={() => setView("search")}>عرض الكل</button></div>
          <div className="table-wrap db-table"><table><thead><tr>{columns.map((head) => <th key={head}>{head}</th>)}</tr></thead><tbody>
            {data.latestOrders.length === 0 && <EmptyRow colSpan={9} />}
            {data.latestOrders.map((order) => {
              const status = orderDashboardStatus(order);
              const cells: ReactNode[] = [formatDateArabic(order.delivery_date), order.order_number || "-", orderCreatedBy(order), orderClientName(order), orderParty(order), formatMoney(order.total), formatMoney(order.paid), formatMoney(order.remaining), <span className={`db-pill db-${dashboardStatusTone[status] ?? "gray"}`}>{status}</span>];
              return <tr key={order.id}>{cells.map((cell, index) => <td key={columns[index]} data-label={columns[index]}>{cell}</td>)}</tr>;
            })}
          </tbody></table></div>
        </div>
        <div className="panel db-alerts">
          <div className="panel-head"><h2>تنبيهات هامة</h2>{due.length > 0 && <span className="db-pill db-red">{formatNumber(due.length)}</span>}</div>
          <div className="db-alert-list">
            {dueGroups.length === 0 && <p className="muted">لا توجد تسليمات متأخرة أو قريبة.</p>}
            {dueGroups.map((group) => <section key={group.title} className={`db-group db-${group.tone}`}>
              <h3>{group.title} ({formatNumber(group.items.length)})</h3>
              {group.items.map(({ order, days }) => <div className="db-alert" key={order.id}>
                <div><strong>{orderClientName(order)}</strong><small>أمر شغل {order.order_number || "-"} · {orderDashboardStatus(order)}</small></div>
                <div className="db-alert-when"><b>{days < 0 ? `متأخر ${formatNumber(-days)} يوم` : days === 0 ? "اليوم" : days === 1 ? "غدا" : `بعد ${formatNumber(days)} يوم`}</b><small>{formatDateArabic(order.delivery_date)}</small></div>
              </div>)}
            </section>)}
          </div>
        </div>
      </section>
      {financialReady && <section className="dashboard-grid three">
        <FinanceMiniTable title="آخر المصروفات" rows={data.latestExpenses} />
        <FinanceMiniTable title="آخر الإيرادات" rows={data.latestRevenues} />
        <div className="panel"><div className="panel-head"><h2>ملخص الشهر</h2></div><div className="donut-card"><div className="donut-ring" /><strong>{formatMoney(data.netTotal)}</strong><span>الصافي</span></div></div>
      </section>}
    </div>
  );
}

export function FinanceMiniTable({ title, rows }: { title: string; rows: DbTransaction[] }) {
  return (
    <div className="panel">
      <div className="panel-head"><h2>{title}</h2></div>
      <div className="table-wrap accounts-table"><table><thead><tr><th>التاريخ</th><th>البيان</th><th>القيمة</th></tr></thead><tbody>
        {rows.length === 0 && <EmptyRow colSpan={3} />}
        {rows.map((row) => <tr key={row.id}><td>{formatDateArabic(row.date || row.created_at)}</td><td>{row.description || row.expense_type || "-"}</td><td>{formatMoney(row.amount ?? row.value ?? row.total)}</td></tr>)}
      </tbody></table></div>
    </div>
  );
}
