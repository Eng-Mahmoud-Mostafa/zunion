import { creatorName as orderCreatedBy } from "../lib/creatorName";
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { formatDateArabic, formatNumber } from "../utils/formatters";
import { ORDER_TYPE_OPTIONS, LEGACY_ORDER_TYPES } from "../../shared/orderTypes";
import { Customer, Order, OrdersListRecord, Session, View, backendJson, listBadgeClass, orderDisplayType, orderFromApi, orderStatusLabel, valueText } from "./shared";
import { OrderDetailsDrawer } from "./orderDetails";

export const archiveTypeOptions = [...LEGACY_ORDER_TYPES.slice(0, 1), ...ORDER_TYPE_OPTIONS.slice(0, 2), ...LEGACY_ORDER_TYPES.slice(1), ...ORDER_TYPE_OPTIONS.slice(2)];

export type ArchiveFilters = {
  orderNumber: string;
  customer: string;
  type: string;
  from: string;
  to: string;
};

export const emptyArchiveFilters: ArchiveFilters = { orderNumber: "", customer: "", type: "", from: "", to: "" };

/**
 * Archive of finished orders. Rows come from /api/orders/archive, which only
 * returns orders whose work_stage is "completed" — the same rule the rest of the
 * app uses to call an order finished — so no local filtering decides what counts
 * as archived. Filters are sent to the server, which matches them against the
 * whole database rather than only the rows already loaded here.
 */
export function ArchivePage({ customers, setOrders, session, setView, onCustomerClick, onOrderClick }: {
  customers: Customer[];
  setOrders: React.Dispatch<React.SetStateAction<Order[]>>;
  session: Session;
  setView: (view: View) => void;
  onCustomerClick?: (code: string, name: string) => void;
  /** Opens the shared order-details tab; the row is passed along for orders outside the shared feed. */
  onOrderClick?: (orderId: string, order?: Order) => void;
}) {
  const [filters, setFilters] = useState<ArchiveFilters>(emptyArchiveFilters);
  const [applied, setApplied] = useState<ArchiveFilters>(emptyArchiveFilters);
  const [rows, setRows] = useState<Order[]>([]);
  const [selected, setSelected] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams();
    if (applied.orderNumber.trim()) params.set("order_number", applied.orderNumber.trim());
    if (applied.customer.trim()) params.set("customer", applied.customer.trim());
    if (applied.type) params.set("type", applied.type);
    if (applied.from) params.set("from", applied.from);
    if (applied.to) params.set("to", applied.to);
    const queryString = params.toString();
    backendJson<{ orders: Array<Record<string, unknown>> }>(`/api/orders/archive${queryString ? `?${queryString}` : ""}`)
      .then((data) => {
        if (!active) return;
        setRows(data.orders.map(orderFromApi));
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setRows([]);
        setError(err instanceof Error ? err.message : "تعذر تحميل الأوردرات المؤرشفة.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [applied]);

  function updateFilter(key: keyof ArchiveFilters, value: string) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function resetFilters() {
    setFilters(emptyArchiveFilters);
    setApplied(emptyArchiveFilters);
  }

  const hasFilters = Boolean(applied.orderNumber.trim() || applied.customer.trim() || applied.type || applied.from || applied.to);

  return (
    <div className="ar-screen">
      <h1 className="ar-title">ارشيف</h1>

      <div className="ar-filters">
        <label className="ar-field">
          <span className="ar-label">رقم الأوردر</span>
          <input type="text" value={filters.orderNumber} placeholder="أدخل رقم الأوردر" onChange={(event) => updateFilter("orderNumber", event.target.value)} />
        </label>
        <label className="ar-field">
          <span className="ar-label">اسم العميل</span>
          <input type="text" value={filters.customer} placeholder="أدخل اسم العميل" onChange={(event) => updateFilter("customer", event.target.value)} />
        </label>
        <label className="ar-field">
          <span className="ar-label">نوع الأوردر</span>
          <select value={filters.type} onChange={(event) => updateFilter("type", event.target.value)}>
            <option value="">الكل</option>
            {archiveTypeOptions.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </label>
        <label className="ar-field">
          <span className="ar-label">من تاريخ</span>
          <input type="date" value={filters.from} onChange={(event) => updateFilter("from", event.target.value)} />
        </label>
        <label className="ar-field">
          <span className="ar-label">إلى تاريخ</span>
          <input type="date" value={filters.to} onChange={(event) => updateFilter("to", event.target.value)} />
        </label>
        <div className="ar-filter-actions">
          <button type="button" className="ar-btn ar-btn-primary" disabled={loading} onClick={() => setApplied(filters)}>
            <Search size={16} />
            بحث
          </button>
          <button type="button" className="ar-btn ar-btn-reset" disabled={loading} onClick={resetFilters}>مسح الفلاتر</button>
        </div>
      </div>

      <div className="ar-table-wrap">
        <table className="ar-table">
          <thead>
            <tr>
              <th>رقم الأوردر</th>
              <th className="order-creator-cell">أُضيف بواسطة</th>
              <th>اسم العميل</th>
              <th>طرف</th>
              <th>نوع الأوردر</th>
              <th>النوع</th>
              <th>اللون</th>
              <th>العدد</th>
              <th>تاريخ الإنهاء</th>
              <th>الحالة</th>
              <th>الإجراءات</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={11} className="ar-state">جارٍ تحميل الأوردرات المؤرشفة…</td></tr>}
            {!loading && error && <tr><td colSpan={11} className="ar-state ar-state-error">{error}</td></tr>}
            {!loading && !error && rows.length === 0 && (
              <tr><td colSpan={11} className="ar-state">{hasFilters ? "لا توجد أوردرات مطابقة للفلاتر المحددة" : "لا توجد أوردرات مؤرشفة حتى الآن"}</td></tr>
            )}
            {!loading && !error && rows.map((order) => (
              <tr key={order.id}>
                <td className="ar-num">{onOrderClick ? <button type="button" className="cd-client-link" onClick={() => onOrderClick(order.id, order)}>{order.order_number}</button> : order.order_number}</td>
                <td className="order-creator-cell" title={orderCreatedBy(order)}>{orderCreatedBy(order)}</td>
                <td>{order.client_name}</td>
                <td>{valueText(order.source_person)}</td>
                <td>{orderDisplayType({ order_type: order.order_type } as OrdersListRecord)}</td>
                <td>{orderDisplayType(order as unknown as OrdersListRecord)}</td>
                <td>{valueText(order.color)}</td>
                <td>{formatNumber(order.quantity)}</td>
                <td>{formatDateArabic(order.completedAt || order.updated_at)}</td>
                <td><span className={listBadgeClass(orderStatusLabel(order))}>{orderStatusLabel(order)}</span></td>
                <td>
                  <button type="button" className="ar-view-btn" onClick={() => (onOrderClick ? onOrderClick(order.id, order) : setSelected(order))}>عرض الأوردر</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <OrderDetailsDrawer open={!!selected} onClose={() => setSelected(null)} order={selected} customers={customers} setOrders={setOrders} session={session} setView={setView} onCustomerClick={onCustomerClick} />
    </div>
  );
}
