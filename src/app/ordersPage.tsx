import { buildFinishingLabelHtml } from "../lib/orderPrint";
import { showToast } from "../utils/successToast";
import { creatorName as orderCreatedBy } from "../lib/creatorName";
import { publishProductionChange, subscribeProductionChanges } from "../lib/productionSync";
import ProductionTools, { useProductionQueue } from "../components/ProductionTools";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Printer, Users } from "lucide-react";
import { DraggableDialog } from "../components/DraggableDialog";
import { formatDateArabic, formatNumber, normalizeDigitsToEnglish } from "../utils/formatters";
import { getOperationStats, type OperationStats } from "../services/statsService";
import { pollWhileVisible } from "../lib/polling";
import { isPrintingType, isSewingType } from "../../shared/orderTypes";
import { AttachmentImage, EmailText, EmptyRow, ErrorPanel, LoadingPanel, MachineRecord, OperationItem, Order, OrderStatus, OrdersListRecord, Role, Session, StatCard, addAudit, backendJson, calculate, dateOnly, escapeHtml, formatDisplayDate, hasPermission, isEmailValue, listBadgeClass, loadManagedUsers, normalizeWorkStage, normalizedFinishingStatus, normalizedOperationStatus, orderDisplayType, orderFromApi, orderQrPng, valueText } from "./shared";
import { OrderForm } from "./orderForm";

export const machineOptions = ["تاجيما 2015", "تاجيما 2007", "الجلوبال", "swf", "تاجيما 2005", "فيا الي جوا", "فيا الي برا"];

export type WorkerRecord = { id: string; name: string; active: boolean; department: string; card_id: string; phone: string };

export function queueWorkerDepartment(queue?: string): string {
  if (queue === "worker") return "operation";
  // The page is keyed "finish" but workers are stored under "finishing".
  if (queue === "finish") return "finishing";
  if (queue === "sewing" || queue === "printing") return queue;
  return "";
}

export async function printFinishingLabel(id: string) {
  const popup = window.open("", "_blank", "width=540,height=600");
  if (!popup) return;
  popup.document.write('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>ليبل التشطيب</title><body>جارٍ تجهيز ليبل التشطيب…</body></html>');
  popup.document.close();
  try {
    // Fetch the full saved record: the finishing queue has only summary columns.
    const payload = await backendJson<{order: Record<string, unknown>}>(`/api/orders/${encodeURIComponent(id)}`);
    const order = orderFromApi(payload.order);
    const qr = await orderQrPng(order, 320);
    if (popup.closed) return;
    popup.document.open();
    popup.document.write(buildFinishingLabelHtml(order, qr));
    popup.document.close();
    popup.focus();
  } catch (error) {
    if (popup.closed) return;
    popup.document.open();
    popup.document.write(`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>تعذر طباعة الليبل</title><body><p role="alert">${escapeHtml(error instanceof Error ? error.message : "تعذر تحميل بيانات الأوردر للطباعة")}</p></body></html>`);
    popup.document.close();
  }
}

export function roleOrders(role: Role, orders: Order[]) {
  if (role === "Operator" || role === "Supervisor" || role === "Worker") return orders.filter((order) => order.workStage === "operation");
  if (role === "Finishing" || role === "Finish") return orders.filter((order) => order.workStage === "finishing");
  return orders;
}

export const ordersListHeaders = [
  "أُضيف بواسطة",
  "تاريخ التسليم",
  "رقم الأوردر",
  "اسم العميل",
  "طرف",
  "النوع",
  "اللون",
  "اللوجو",
  "العدد",
  "حالة التشغيل",
  "حالة التشطيب",
  "شغل جاهز",
] as const;

export const finishListHeaders = [
  "أُضيف بواسطة",
  "رقم الاوردر",
  "تاريخ التسليم",
  "اسم العميل",
  "النوع",
  "اللوجو",
  "العدد",
  "اسم العامل",
  "حاله التشطيب",
  "شغل جاهز",
] as const;

/**
 * متابعة أوردرات now uses the same columns as the base list — the QR code and the
 * modification info (آخر تعديل بواسطة / عدد التعديلات) moved into order details.
 */
export const trackingListHeaders = ordersListHeaders;

/**
 * Fixed column widths (px) per header set, so the one table that renders both the
 * header and the body sizes every column identically and each heading sits exactly
 * above its values. Index order matches the matching *Headers array.
 */
export const ordersListColWidths = [220, 120, 140, 150, 110, 90, 90, 90, 80, 130, 130, 110];

export const finishListColWidths = [240, 150, 130, 150, 90, 90, 80, 140, 130, 110];

export function colWidthsFor(headers: readonly string[]): number[] {
  if (headers === finishListHeaders) return finishListColWidths;
  return ordersListColWidths;
}

/** An open worker/supervisor assignment window for one order (تشغيل تطريز). */
export type StaffWindowState = { workers: string[]; supervisors: string[]; saving: boolean; error: string };

/** Same set of names regardless of order (used to detect unsaved assignment edits). */
export function sameNames(a: string[], b: string[]) {
  return a.length === b.length && [...a].sort().join("\u0000") === [...b].sort().join("\u0000");
}

/** Calendar day (YYYY-MM-DD) of a timestamp in the business time zone. */
export function cairoDateKey(value: unknown): string {
  const parsed = new Date(String(value ?? ""));
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).format(parsed);
}

export function orderDisplayNumber(order: OrdersListRecord) {
  return valueText(order.order_number);
}

export function orderDisplayClient(order: OrdersListRecord) {
  return valueText(order.client_name || order.customer_name || order.customer_name_snapshot);
}

export function orderDisplayLogo(order: OrdersListRecord) {
  return valueText(order.logoName || order.logo_place || order.logo_status);
}

export function orderDisplayParty(order: OrdersListRecord) {
  return valueText(order.source_person || order.source_party || order.party);
}

export function orderDisplayColor(order: OrdersListRecord) {
  return valueText(order.color);
}

export function orderDisplayQuantity(order: OrdersListRecord) {
  return formatNumber(Number(order.quantity ?? order.pieces_count ?? 0));
}

// Derive the work-flow status from the modern orders columns (status enum +
// work_stage) when the legacy per-stage columns are absent.
export function isSewingOrder(order: OrdersListRecord) {
  return isSewingType(order.order_type || order.service_type || order.productName || order.product_name_snapshot);
}

export function isPrintingOrder(order: OrdersListRecord) {
  return isPrintingType(order.order_type || order.service_type || order.productName || order.product_name_snapshot);
}

export function orderOperationStatusText(order: OrdersListRecord) {
  if (isSewingOrder(order)) {
    if (String(order.sewing_status ?? "").trim() === "done") return "تم";
    if (String(order.sewing_worker ?? "").trim()) return "جاري التشغيل";
    return "لم يبدأ";
  }
  if (isPrintingOrder(order)) {
    if (String(order.printing_status ?? "").trim() === "done") return "تم";
    if (String(order.printing_worker ?? "").trim()) return "جاري التشغيل";
    return "لم يبدأ";
  }
  if (order.operation_status) return normalizedOperationStatus(order.operation_status);
  const status = String(order.status || "").trim();
  if (status === "WORKER_DONE") return "تم";
  if (["SENT_TO_WORKER", "WORKER_STARTED"].includes(status)) return "جاري التشغيل";
  return "لم يبدأ";
}

export function orderFinishingStatusText(order: OrdersListRecord) {
  if (order.finishing_status) return normalizedFinishingStatus(order.finishing_status);
  const status = String(order.status || "").trim();
  if (status === "FINISH_DONE") return "تم";
  if (["SENT_TO_FINISH", "FINISH_STARTED"].includes(status)) return "جاري التشطيب";
  return "لم يبدأ";
}

export function orderReadyStatus(order: OrdersListRecord) {
  const text = String(order.delivery_status || order.order_status || order.workStage || order.work_stage || order.status || "").trim();
  // A finished/completed order reads as "تم الانتهاء" in متابعة أوردرات.
  return ["جاهز", "جاهز للإرسال", "تم التسليم", "completed", "READY", "DELIVERED", "CUSTOMER_MESSAGED"].includes(text) ? "تم الانتهاء" : "غير جاهز";
}

export function OrdersListRow({ order, onCustomerClick, onOrderClick, highlight }: { order: OrdersListRecord; onCustomerClick?: (code: string, name: string) => void; onOrderClick?: (orderId: string) => void; highlight?: boolean }) {
  const operationStatus = orderOperationStatusText(order);
  const finishingStatus = orderFinishingStatusText(order);
  const readyStatus = orderReadyStatus(order);
  const createdBy = orderCreatedBy(order);
  const clientName = valueText(order.client_name || order.customer_name || order.customer_name_snapshot);
  const clientCode = String(order.client_code || "");
  const handleClick = onCustomerClick && clientName !== "--" ? () => onCustomerClick(clientCode, clientName) : undefined;
  const orderItems = Array.isArray(order.operationItems) ? (order.operationItems as OperationItem[]) : [];
  const thumbSrc = orderItems.find((i) => i.workOrderImage || i.logoImage)?.workOrderImage || orderItems.find((i) => i.logoImage)?.logoImage || "";
  return (
    <tr className={highlight ? "ws-row-highlight" : undefined} data-order-row-id={order.id}>
      <td className={isEmailValue(createdBy) ? "email-cell" : undefined}>{isEmailValue(createdBy) ? <EmailText email={createdBy} /> : createdBy}</td>
      <td>{formatDateArabic(String(order.delivery_date || ""))}</td>
      <td className="orders-list-num">{onOrderClick ? <button type="button" className="cd-client-link" onClick={() => onOrderClick(String(order.id || order.order_number))}>{orderDisplayNumber(order)}</button> : orderDisplayNumber(order)}{thumbSrc && <span className="orders-list-thumb"><AttachmentImage src={thumbSrc} alt="صورة الأوردر" /></span>}</td>
      <td>{handleClick ? <button type="button" className="cd-client-link" onClick={handleClick}>{clientName}</button> : clientName}</td>
      <td>{orderDisplayParty(order)}</td>
      <td>{orderDisplayType(order)}</td>
      <td>{orderDisplayColor(order)}</td>
      <td>{orderDisplayLogo(order)}</td>
      <td>{orderDisplayQuantity(order)}</td>
      <td><span className={listBadgeClass(operationStatus)}>{operationStatus}</span></td>
      <td><span className={listBadgeClass(finishingStatus)}>{finishingStatus}</span></td>
      <td><span className={listBadgeClass(readyStatus)}>{readyStatus}</span></td>
    </tr>
  );
}

export function FinishOrdersListRow({ order, onCustomerClick, onOrderClick, highlight }: { order: OrdersListRecord; onCustomerClick?: (code: string, name: string) => void; onOrderClick?: (orderId: string) => void; highlight?: boolean }) {
  const finishingStatus = orderFinishingStatusText(order);
  const readyStatus = orderReadyStatus(order);
  const createdBy = orderCreatedBy(order);
  const clientName = valueText(order.client_name || order.customer_name || order.customer_name_snapshot);
  const clientCode = String(order.client_code || "");
  const handleClick = onCustomerClick && clientName !== "--" ? () => onCustomerClick(clientCode, clientName) : undefined;
  const orderItems = Array.isArray(order.operationItems) ? (order.operationItems as OperationItem[]) : [];
  const thumbSrc = orderItems.find((i) => i.workOrderImage || i.logoImage)?.workOrderImage || orderItems.find((i) => i.logoImage)?.logoImage || "";
  return (
    <tr className={highlight ? "ws-row-highlight" : undefined} data-order-row-id={order.id}>
      <td className={isEmailValue(createdBy) ? "email-cell" : undefined}>{isEmailValue(createdBy) ? <EmailText email={createdBy} /> : createdBy}</td>
      <td className="orders-list-num">{onOrderClick ? <button type="button" className="cd-client-link" onClick={() => onOrderClick(String(order.id || order.order_number))}>{orderDisplayNumber(order)}</button> : orderDisplayNumber(order)}{thumbSrc && <span className="orders-list-thumb"><AttachmentImage src={thumbSrc} alt="صورة الأوردر" /></span>}</td>
      <td>{formatDateArabic(String(order.delivery_date || ""))}</td>
      <td>{handleClick ? <button type="button" className="cd-client-link" onClick={handleClick}>{clientName}</button> : clientName}</td>
      <td>{orderDisplayType(order)}</td>
      <td>{orderDisplayLogo(order)}</td>
      <td>{orderDisplayQuantity(order)}</td>
      <td>{valueText(order.worker_name)}</td>
      <td><span className={listBadgeClass(finishingStatus)}>{finishingStatus}</span></td>
      <td><span className={listBadgeClass(readyStatus)}>{readyStatus}</span></td>
    </tr>
  );
}

export type WorkerSpreadRow = {
  id: string;
  orderNumber: string;
  deliveryDate: string;
  addedBy: string;
  client: string;
  party: string;
  type: string;
  color: string;
  logo: string;
  quantity: number;
  machine: string;
  worker: string;
  started: boolean;
  problem: string;
  finished: boolean;
};

export function workerRowFromOrder(order: Order): WorkerSpreadRow {
  return {
    id: order.id,
    orderNumber: order.order_number,
    deliveryDate: formatDisplayDate(order.delivery_date),
    addedBy: orderCreatedBy(order),
    client: order.client_name,
    party: order.source_person || "",
    type: order.order_type || order.productName || "",
    color: order.color || "",
    logo: order.logoName || order.logo_place || order.logo_status || "",
    quantity: Number(order.quantity || 0),
    machine: order.machineName ?? "",
    worker: order.worker_name || "",
    started: order.operation_status !== "لم يبدأ",
    problem: order.production_notes || order.notes || "",
    finished: order.workStage === "finishing" || order.operation_status === "تم",
  };
}

export type SewingRow = {
  id: string;
  orderNumber: string;
  deliveryDate: string;
  addedBy: string;
  client: string;
  party: string;
  type: string;
  color: string;
  logo: string;
  quantity: number;
  sewingWorker: string;
  problem: string;
  done: boolean;
};

export function sewingRowFromRaw(row: Record<string, unknown>): SewingRow {
  return {
    id: String(row.id ?? ""),
    orderNumber: valueText(row.order_number),
    deliveryDate: formatDisplayDate(row.delivery_date),
    addedBy: orderCreatedBy(row as OrdersListRecord),
    client: orderDisplayClient(row as OrdersListRecord),
    party: String(row.source_party ?? row.party ?? row.source_person ?? ""),
    type: String(row.type ?? row.product_name_snapshot ?? ""),
    color: String(row.color ?? ""),
    logo: String(row.logo_name || (row.logo_place ?? row.logo_status ?? "")),
    quantity: Number(row.quantity ?? row.pieces_count ?? 0),
    sewingWorker: String(row.sewing_worker ?? ""),
    problem: valueText(row.production_notes ?? row.quality_notes, ""),
    done: String(row.sewing_status ?? "").trim() === "done",
  };
}

export type PrintingRow = {
  id: string;
  orderNumber: string;
  deliveryDate: string;
  addedBy: string;
  client: string;
  party: string;
  type: string;
  color: string;
  logo: string;
  quantity: number;
  printingWorker: string;
  problem: string;
  done: boolean;
};

export function printingRowFromRaw(row: Record<string, unknown>): PrintingRow {
  return {
    id: String(row.id ?? ""),
    orderNumber: valueText(row.order_number),
    deliveryDate: formatDisplayDate(row.delivery_date),
    addedBy: orderCreatedBy(row as OrdersListRecord),
    client: orderDisplayClient(row as OrdersListRecord),
    party: String(row.source_party ?? row.party ?? row.source_person ?? ""),
    type: String(row.type ?? row.product_name_snapshot ?? ""),
    color: String(row.color ?? ""),
    logo: String(row.logo_name || (row.logo_place ?? row.logo_status ?? "")),
    quantity: Number(row.quantity ?? row.pieces_count ?? 0),
    printingWorker: String(row.printing_worker ?? ""),
    problem: valueText(row.production_notes ?? row.quality_notes, ""),
    done: String(row.printing_status ?? "").trim() === "done",
  };
}

export type FinishingRow = {
  id: string;
  orderNumber: string;
  deliveryDate: string;
  addedBy: string;
  client: string;
  party: string;
  type: string;
  color: string;
  logo: string;
  quantity: number;
  finishingWorker: string;
  problem: string;
  done: boolean;
  ready: boolean;
};

export function finishingRowFromRaw(row: Record<string, unknown>): FinishingRow {
  const finishingRaw = String(row.finishing_status ?? "").trim();
  const statusRaw = String(row.status ?? "").trim();
  return {
    id: String(row.id ?? ""),
    orderNumber: valueText(row.order_number),
    deliveryDate: formatDisplayDate(row.delivery_date),
    addedBy: orderCreatedBy(row as OrdersListRecord),
    client: orderDisplayClient(row as OrdersListRecord),
    party: String(row.source_party ?? row.party ?? row.source_person ?? ""),
    type: String(row.type ?? row.product_name_snapshot ?? ""),
    color: String(row.color ?? ""),
    logo: String(row.logo_name || (row.logo_place ?? row.logo_status ?? "")),
    quantity: Number(row.quantity ?? row.pieces_count ?? 0),
    finishingWorker: String(row.finishing_worker ?? ""),
    problem: valueText(row.finishing_notes ?? row.production_notes ?? row.quality_notes, ""),
    done: finishingRaw === "done" || finishingRaw === "FINISH_DONE" || normalizedFinishingStatus(finishingRaw) === "تم" || statusRaw === "FINISH_DONE",
    ready: orderReadyStatus(row as OrdersListRecord) !== "غير جاهز",
  };
}

export function workerNameOptions(): string[] {
  try {
    const names = loadManagedUsers()
      .filter((user) => user.role === "Worker" && user.status === "active")
      .map((user) => (user.fullName || user.username).trim())
      .filter((name) => name.length > 0);
    return Array.from(new Set(names));
  } catch {
    return [];
  }
}

export function supervisorNameOptions(): string[] {
  try {
    const names = loadManagedUsers()
      .filter((user) => user.role === "Supervisor" && user.status === "active")
      .map((user) => (user.fullName || user.username).trim())
      .filter((name) => name.length > 0);
    return Array.from(new Set(names));
  } catch {
    return [];
  }
}

export function applyBackendStatus(order: Order, status: string): Order {
  const operation = status === "SENT_TO_WORKER" || status === "WORKER_STARTED";
  const done = status === "WORKER_DONE";
  return {
    ...order,
    workStage: done ? "finishing" : operation ? "operation" : order.workStage,
    order_status: done ? "في التشطيب" : operation ? "في التشغيل" : order.order_status,
    operation_status: done ? "تم" : operation ? "جاري التشغيل" : "لم يبدأ",
    finishing_status: done ? "جاري التشطيب" : operation ? "لم يبدأ" : order.finishing_status,
    updated_at: new Date().toISOString(),
  };
}

export function measureTextWidth(text: string, fontValue: string) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return text.length * 7;
  ctx.font = fontValue;
  return ctx.measureText(text).width;
}

export function fitSelectFont(select: HTMLSelectElement) {
  const style = window.getComputedStyle(select);
  const family = style.fontFamily || "sans-serif";
  const baseSize = parseFloat(style.fontSize) || 14;
  const available = select.clientWidth - 28;
  if (available <= 16 || select.options.length === 0) return;
  const longest = Array.from(select.options).reduce(
    (acc, option) => ((option.textContent || "").length > acc.length ? option.textContent || "" : acc),
    "",
  );
  let size = Math.min(baseSize, 16);
  while (size > 12 && measureTextWidth(longest, `bold ${size}px ${family}`) > available) {
    size -= 1;
  }
  select.style.fontSize = `${size}px`;
}

export function fitTextElement(el: HTMLElement, baseSize: number) {
  const element = el.querySelector<HTMLElement>("button") || el;
  const text = (element.textContent || "").trim();
  if (!text) return;
  element.style.whiteSpace = "nowrap";
  element.style.overflow = "hidden";
  element.style.textOverflow = "clip";
  element.style.overflowWrap = "normal";
  let size = baseSize;
  element.style.fontSize = `${size}px`;
  let guard = 0;
  while (element.scrollWidth > element.clientWidth && size > 12 && guard < 24) {
    size -= 1;
    element.style.fontSize = `${size}px`;
    guard += 1;
  }
  if (element.scrollWidth > element.clientWidth) {
    element.dataset.wsFit = "wrapped";
    element.style.whiteSpace = "normal";
    element.style.overflow = "visible";
    element.style.overflowWrap = "anywhere";
    element.style.textOverflow = "clip";
  } else {
    element.dataset.wsFit = "fitted";
  }
}

export function applyWsTextFit(container: HTMLElement) {
  for (const select of Array.from(container.querySelectorAll<HTMLSelectElement>("select"))) {
    fitSelectFont(select);
  }
  const cells = Array.from(container.querySelectorAll<HTMLElement>("th, td"));
  for (const cell of cells) {
    if (cell.dataset.wsFit === "wrapped") continue;
    if (cell.querySelector("select, textarea, input")) continue;
    fitTextElement(cell, cell.tagName === "TH" ? 16 : 14);
  }
}

export function OrdersInfiniteList({ headers, columns, rows, total, colSpan, rowLimit, onLoadMore, empty }: {
  headers: React.ReactNode;
  columns: number[];
  rows: React.ReactNode[];
  total: number;
  colSpan: number;
  rowLimit: number;
  onLoadMore: () => void;
  empty: boolean;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLTableRowElement>(null);
  const onLoadMoreRef = useRef(onLoadMore);
  onLoadMoreRef.current = onLoadMore;
  // One table for header + body guarantees every heading sits exactly above its
  // values; the colgroup gives both the identical, fixed column widths.
  const minWidth = columns.reduce((sum, width) => sum + width, 0);

  useEffect(() => {
    const body = bodyRef.current;
    const sentinel = sentinelRef.current;
    if (!body || !sentinel || rowLimit >= total) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) onLoadMoreRef.current();
    }, { root: body, rootMargin: "600px 0px", threshold: 0 });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [rowLimit, total]);

  return (
    <section className="table-wrap orders-list-table-wrap orders-infinite-list">
      <div className="orders-table-scroll" ref={bodyRef}>
        <table className="orders-list-table" style={{ minWidth, tableLayout: "fixed" }}>
          <colgroup>{columns.map((width, index) => <col key={index} style={{ width }} />)}</colgroup>
          <thead><tr>{headers}</tr></thead>
          <tbody>
            {empty && <EmptyRow colSpan={colSpan} />}
            {rows}
            {rowLimit < total && (
              <tr ref={sentinelRef} className="orders-table-more">
                <td colSpan={colSpan}>جارٍ تحميل المزيد...</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function OrdersPage({ orders, setOrders, session, queue, machines = [], onCustomerClick, onOrderClick, onFinished, goToOrderId, onGoToOrderHandled, onDistribute, hideFinished }: { orders: Order[]; setOrders: React.Dispatch<React.SetStateAction<Order[]>>; session: Session; queue?: "worker" | "finish" | "sewing" | "printing"; machines?: MachineRecord[]; onCustomerClick?: (code: string, name: string) => void; onOrderClick?: (orderId: string) => void; onFinished?: (orderId: string) => void; goToOrderId?: string | null; onGoToOrderHandled?: () => void; onDistribute?: () => void; hideFinished?: boolean }) {
  const [remoteOps, setRemoteOps] = useState<OperationStats | null>(null);
  const [remoteLoading, setRemoteLoading] = useState(Boolean(queue));
  const [remoteError, setRemoteError] = useState("");
  const [editing, setEditing] = useState<Order | null>(null);
  const [rowLimit, setRowLimit] = useState(100);
  const [dateSort, setDateSort] = useState<"none" | "asc" | "desc">("none");
  const [rangeField, setRangeField] = useState<"delivery" | "created">("delivery");
  const [rangeFrom, setRangeFrom] = useState("");
  const [rangeTo, setRangeTo] = useState("");
  const [historyOrder, setHistoryOrder] = useState<Order | null>(null);
  const [qrOrder, setQrOrder] = useState<Order | null>(null);
  const [spreadSort, setSpreadSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const [machineOverrides, setMachineOverrides] = useState<Record<string, string>>({});
  const [cellSaving, setCellSaving] = useState<Record<string, boolean>>({});
  const completingProductionRef = useRef<Set<string>>(new Set());
  const [cellError, setCellError] = useState<Record<string, string>>({});
  const [embroideryOrders, setEmbroideryOrders] = useState<Order[] | null>(null);
  const [embroideryError, setEmbroideryError] = useState("");
  useEffect(() => {
    if(queue !== "worker") return;
    let active=true; let generation=0;
    const refresh=async()=>{const request=++generation;try {
      const data=await backendJson<{orders:Record<string,unknown>[]}> ("/api/production/embroidery/queue");
      if(active && request===generation){setEmbroideryOrders(data.orders.map(orderFromApi));setEmbroideryError("");}
    } catch(error){if(active && request===generation)setEmbroideryError(error instanceof Error?error.message:"تعذر تحميل التطريز");}};
    void refresh();
    const unsubscribe=subscribeProductionChanges(({completedOrderId})=>{if(completedOrderId)setEmbroideryOrders(current=>current?.filter(o=>o.id!==completedOrderId)??null);void refresh();});
    const stopPolling=pollWhileVisible(refresh,30_000);
    return ()=>{active=false;generation++;unsubscribe();stopPolling();};
  },[queue]);
  const [queueRefresh, setQueueRefresh] = useState(0);
  const productionStage = queue === "worker" ? "embroidery" : queue === "printing" || queue === "sewing" ? queue : undefined;
  const savedQueue = useProductionQueue(productionStage, queueRefresh);
  const priorityRank = (id: string) => { const index = savedQueue.ids.indexOf(id); return index < 0 ? Number.MAX_SAFE_INTEGER : index; };
  const [workerEditId, setWorkerEditId] = useState<string | null>(null);
  const [problemEditId, setProblemEditId] = useState<string | null>(null);
  const [problemDraft, setProblemDraft] = useState("");
  const [workerOverrides, setWorkerOverrides] = useState<Record<string, string>>({});
  const [statusOverrides, setStatusOverrides] = useState<Record<string, Partial<Record<"started" | "finished", boolean>>>>({});
  const [problemOverrides, setProblemOverrides] = useState<Record<string, string>>({});
  const [staffWindows, setStaffWindows] = useState<Record<string, StaffWindowState>>({});
  const [highlightOrderId, setHighlightOrderId] = useState<string | null>(null);
  const [gotoNotice, setGotoNotice] = useState("");
  const [workersRegistry, setWorkersRegistry] = useState<WorkerRecord[]>([]);
  const [sewingRows, setSewingRows] = useState<SewingRow[]>([]);
  const [sewingLoading, setSewingLoading] = useState(false);
  const [sewingError, setSewingError] = useState("");
  const [printingRows, setPrintingRows] = useState<PrintingRow[]>([]);
  const [printingLoading, setPrintingLoading] = useState(false);
  const [printingError, setPrintingError] = useState("");
  const [finishingRows, setFinishingRows] = useState<FinishingRow[]>([]);
  const [upcomingRows, setUpcomingRows] = useState<FinishingRow[]>([]);
  const [finishingLoading, setFinishingLoading] = useState(false);
  const [finishingError, setFinishingError] = useState("");
  const wsWrapRef = useRef<HTMLDivElement | null>(null);

  function withoutKey<T>(record: Record<string, T>, key: string): Record<string, T> {
    const next = { ...record };
    delete next[key];
    return next;
  }

  function completeProduction(id: string, stage: "sewing" | "printing") {
    const key = `${id}:complete`;
    if (completingProductionRef.current.has(id)) return;
    completingProductionRef.current.add(id);
    setCellSaving((current) => ({ ...current, [key]: true }));
    setCellError((current) => withoutKey(current, key));
    void backendJson(`/api/orders/${encodeURIComponent(id)}/complete-production`, {
      method: "PATCH",
      body: JSON.stringify({ stage }),
    }).then(() => {
      if (stage === "sewing") setSewingRows((current) => current.filter((row) => row.id !== id));
      else setPrintingRows((current) => current.filter((row) => row.id !== id));
      setOrders((current) => current.map((order) => order.id === id
        ? { ...applyBackendStatus(order, "WORKER_DONE"), [stage === "sewing" ? "sewing_status" : "printing_status"]: "done" }
        : order));
      publishProductionChange(id);
      setQueueRefresh(value => value + 1);
      onFinished?.(id);
      showToast("تم إنهاء التشغيل وتحويل الأوردر إلى التشطيب بحمد الله");
    }).catch((failure: Error & { status?: number }) => {
      // Show why the server refused; its few English replies get an Arabic reason.
      const reason = /[\u0600-\u06FF]/.test(failure.message) ? failure.message
        : failure.status === 403 ? "هذا الحساب غير مسموح له بإنهاء هذه المرحلة" : "حاول مرة أخرى.";
      const code = failure.status ? ` (${failure.status})` : "";
      setCellError((current) => ({ ...current, [key]: `تعذر نقل الأوردر إلى التشطيب: ${reason}${code}` }));
    }).finally(() => {
      completingProductionRef.current.delete(id);
      setCellSaving((current) => withoutKey(current, key));
    });
  }

  function completionFeedback(id: string) {
    if (cellSaving[`${id}:complete`]) return <span className="ws-feedback ws-saving">جارِ النقل…</span>;
    const error = cellError[`${id}:complete`];
    return error ? <span className="ws-feedback ws-error">{error}</span> : null;
  }

  function renderOrdersListHeaders(headers: readonly string[] = ordersListHeaders) {
    return headers.map((head) => (
      <th key={head}>
        {head === "تاريخ التسليم" ? (
          <button
            type="button"
            className="table-sort-button"
            onClick={() => setDateSort((current) => current === "asc" ? "desc" : "asc")}
          >
            {head}{dateSort === "asc" ? " ↑" : dateSort === "desc" ? " ↓" : ""}
          </button>
        ) : head}
      </th>
    ));
  }

  useEffect(() => {
    if (!queue || queue === "sewing" || queue === "printing" || queue === "finish") return;
    let active = true;
    setRemoteLoading(true);
    getOperationStats()
      .then((stats) => { if (active) setRemoteOps(stats); })
      .catch((err) => { if (active) setRemoteError(err instanceof Error ? err.message : "تعذر تحميل بيانات التشغيل."); })
      .finally(() => { if (active) setRemoteLoading(false); });
    return () => { active = false; };
  }, [queue]);

  useEffect(() => {
    const dept = queueWorkerDepartment(queue);
    if (!dept) return;
    let active = true;
    const loadDirectory = () => {
      void backendJson<{ workers: WorkerRecord[] }>(`/api/workers?department=${encodeURIComponent(dept)}`)
        .then(data=>{if(active)setWorkersRegistry(data.workers);}).catch(()=>undefined);
    };
    loadDirectory();
    return () => { active = false; };
  }, [queue]);

  useEffect(() => {
    if (queue !== "sewing") return;
    let active = true;
    setSewingLoading(true);
    setSewingError("");
    backendJson<{ orders: Array<Record<string, unknown>> }>("/api/production/sewing/queue")
      .then((payload) => { if (active) setSewingRows(payload.orders.filter((row) => !["finishing", "completed", "cancelled"].includes(String(row.work_stage ?? ""))).map(sewingRowFromRaw)); })
      .catch((error) => { if (active) setSewingError(error instanceof Error ? error.message : "تعذر تحميل أوردرات الخياطة."); })
      .finally(() => { if (active) setSewingLoading(false); });
    return () => { active = false; };
  }, [queue]);

  useEffect(() => {
    if (queue !== "printing") return;
    let active = true;
    setPrintingLoading(true);
    setPrintingError("");
    backendJson<{ orders: Array<Record<string, unknown>> }>("/api/production/printing/queue")
      .then((payload) => { if (active) setPrintingRows(payload.orders.filter((row) => !["finishing", "completed", "cancelled"].includes(String(row.work_stage ?? ""))).map(printingRowFromRaw)); })
      .catch((error) => { if (active) setPrintingError(error instanceof Error ? error.message : "تعذر تحميل أوردرات الطباعة."); })
      .finally(() => { if (active) setPrintingLoading(false); });
    return () => { active = false; };
  }, [queue]);

  useEffect(() => {
    if (queue !== "finish") return;
    let active = true;
    setFinishingLoading(true);
    setFinishingError("");
    const refresh = () => backendJson<{ orders: Array<Record<string, unknown>> }>("/api/orders?workStage=finishing&draft=false")
      .then((payload) => { if (active) setFinishingRows(payload.orders.map(finishingRowFromRaw)); })
      .catch((error) => { if (active) setFinishingError(error instanceof Error ? error.message : "تعذر تحميل أوردرات التشطيب."); })
      .finally(() => { if (active) setFinishingLoading(false); });
    // Orders still in التشغيل, shown locked. A failure here leaves the main list usable.
    const refreshUpcoming = () => backendJson<{ orders: Array<Record<string, unknown>> }>("/api/finishing/upcoming")
      .then((payload) => { if (active) setUpcomingRows(payload.orders.map(finishingRowFromRaw)); })
      .catch((error) => console.warn("[Zunion] Upcoming finishing orders failed to load.", error));
    const refreshAll = () => Promise.all([refresh(), refreshUpcoming()]);
    void refreshAll();
    const unsubscribe=subscribeProductionChanges(()=>{void refreshAll();});
    const stopPolling=pollWhileVisible(refreshAll,30_000);
    return () => {active=false;unsubscribe();stopPolling();};
  }, [queue]);

  useEffect(() => {
    if (queue !== "worker") return;
    const wrap = wsWrapRef.current;
    if (!wrap) return;
    let raf = 0;
    const fit = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => applyWsTextFit(wrap));
    };
    fit();
    const delayed = window.setTimeout(fit, 350);
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    window.addEventListener("resize", fit);
    window.addEventListener("load", fit);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(delayed);
      ro.disconnect();
      window.removeEventListener("resize", fit);
      window.removeEventListener("load", fit);
    };
  }, [queue, orders, remoteOps, machineOverrides, workerOverrides, statusOverrides, problemOverrides, spreadSort, cellSaving, workerEditId, problemEditId, problemDraft]);

  useEffect(() => {
    if (!goToOrderId) return;
    onGoToOrderHandled?.();
    const list = queue === "finish"
      ? orders.filter((order) => order.workStage === "finishing" || (order.workStage === "operation" && order.operation_status === "تم"))
      : roleOrders(session.role, orders);
    const index = list.findIndex((order) => order.id === goToOrderId);
    if (index >= 0) {
      setDateSort("none");
      setSpreadSort(null);
      setRowLimit(Math.max(1, Math.ceil((index + 1) / 100) * 100));
      setHighlightOrderId(goToOrderId);
      setGotoNotice("");
    } else {
      setHighlightOrderId(null);
      setGotoNotice(queue === "finish" ? "الأوردر لم يصل إلى مرحلة التشطيب بعد." : "الأوردر غير موجود في القائمة الحالية.");
    }
  }, [goToOrderId, queue, orders, session.role]);

  useEffect(() => {
    if (!highlightOrderId) return;
    const timer = window.setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-order-row-id="${highlightOrderId}"]`);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
    const clear = window.setTimeout(() => { setHighlightOrderId(null); setGotoNotice(""); }, 4000);
    return () => { window.clearTimeout(timer); window.clearTimeout(clear); };
  }, [highlightOrderId]);

  let body: ReactNode;

  if (queue === "sewing") {
    body = renderSewingSpread();
  } else if (queue === "printing") {
    body = renderPrintingSpread();
  } else if (queue === "finish") {
    body = renderFinishingSpread();
  } else if (queue === "worker") {
    body = renderWorkerSpread();
  }

  // Hooks must run on every render: keep these above the conditional returns below.
  const baseOrders = useMemo(() => {
    const nonDrafts = orders.filter((order) => !order.draft);
    if (queue === "finish") return nonDrafts.filter((order) => order.workStage === "finishing" || (order.workStage === "operation" && order.operation_status === "تم"));
    // متابعة أوردرات leaves finished orders to الأرشيف; البحث still lists everything.
    return roleOrders(session.role, hideFinished ? nonDrafts.filter((order) => order.workStage !== "completed") : nonDrafts);
  }, [orders, queue, session.role, hideFinished]);

  const filtered = useMemo(() => {
    // Optional date range (tracking only): both ends inclusive, either end may be empty.
    const ranged = queue || (!rangeFrom && !rangeTo) ? baseOrders : baseOrders.filter((order) => {
      const day = rangeField === "created" ? cairoDateKey(order.created_at) : dateOnly(order.delivery_date);
      if (!day) return false;
      if (rangeFrom && day < rangeFrom) return false;
      if (rangeTo && day > rangeTo) return false;
      return true;
    });
    if (dateSort === "none") return ranged;
    return [...ranged].sort((a, b) => {
      const first = new Date(a.delivery_date || "").getTime() || 0;
      const second = new Date(b.delivery_date || "").getTime() || 0;
      return dateSort === "asc" ? first - second : second - first;
    });
  }, [baseOrders, dateSort, queue, rangeField, rangeFrom, rangeTo]);

  if (queue && remoteOps && remoteOps.orders.length > 0 && orders.length === 0) {
    if (remoteLoading) return <LoadingPanel />;
    if (remoteError || !remoteOps) return <ErrorPanel message={remoteError || "تعذر تحميل البيانات."} />;
    const sortedRemote = dateSort === "none" ? remoteOps.orders : [...remoteOps.orders].sort((a, b) => {
      const first = new Date(String(a.delivery_date || "")).getTime() || 0;
      const second = new Date(String(b.delivery_date || "")).getTime() || 0;
      return dateSort === "asc" ? first - second : second - first;
    });
    return (
      <div className="stack operation-screen">
        <section className="stats-grid">
          <StatCard title="قيد التشغيل" value={formatNumber(remoteOps.inOperation)} tone="danger" />
          <StatCard title="قيد التشطيب" value={formatNumber(remoteOps.inFinishing)} />
          <StatCard title="جاهز للإرسال" value={formatNumber(remoteOps.readyToSend)} />
          <StatCard title="تسليم اليوم" value={formatNumber(remoteOps.deliveryToday)} />
        </section>
        <OrdersInfiniteList
          headers={renderOrdersListHeaders(queue === "finish" ? finishListHeaders : undefined)}
          columns={colWidthsFor(queue === "finish" ? finishListHeaders : ordersListHeaders)}
          rows={sortedRemote.slice(0, rowLimit).map((order) => queue === "finish" ? <FinishOrdersListRow key={order.id} order={order} onCustomerClick={onCustomerClick} onOrderClick={onOrderClick} /> : <OrdersListRow key={order.id} order={order} onCustomerClick={onCustomerClick} onOrderClick={onOrderClick} />)}
          total={sortedRemote.length}
          colSpan={queue === "finish" ? finishListHeaders.length : ordersListHeaders.length}
          rowLimit={rowLimit}
          onLoadMore={() => setRowLimit((value) => value + 100)}
          empty={sortedRemote.length === 0}
        />
      </div>
    );
  }

  function save(order: Order) {
    const previous = orders.find((item) => item.id === order.id);
    setOrders((current) => current.map((item) => item.id === order.id ? order : item));
    addAudit(session, previous?.paid !== order.paid ? "PAYMENT_UPDATED" : "ORDER_EDITED", "orders", order.id, previous, order);
    setEditing(null);
  }

  function changeStatus(order: Order, orderStatus: OrderStatus) {
    const nextStage = ["مشكلة جودة", "متأخر"].includes(orderStatus) ? order.workStage : normalizeWorkStage(orderStatus);
    const next = calculate({ ...order, workStage: nextStage, order_status: orderStatus, updated_at: new Date().toISOString() });
    setOrders((current) => current.map((item) => item.id === order.id ? next : item));
    addAudit(session, "STATUS_CHANGED", "orders", order.id, { order_status: order.order_status, workStage: order.workStage }, { order_status: orderStatus, workStage: next.workStage });
  }

  function transition(order: Order, label: string, patch: Partial<Order>) {
    const next = calculate({ ...order, ...patch, updated_at: new Date().toISOString() });
    setOrders((current) => current.map((item) => item.id === order.id ? next : item));
    addAudit(session, label, "orders", order.id, order, next);
  }

  function remove(id: string) {
    if (!confirm("هل تريد حذف الأوردر؟")) return;
    setOrders((current) => current.filter((order) => order.id !== id));
    addAudit(session, "ORDER_DELETED", "orders", id);
  }

  // One floating assignment window per order; opening an order that already has
  // a window keeps its unsaved selections.
  function openStaffPanel(order: Order) {
    setStaffWindows((current) => (current[order.id]
      ? current
      : { ...current, [order.id]: { workers: order.operationWorkers ?? [], supervisors: order.operationSupervisors ?? [], saving: false, error: "" } }));
  }

  function updateStaffWindow(id: string, patch: Partial<StaffWindowState>) {
    setStaffWindows((current) => (current[id] ? { ...current, [id]: { ...current[id], ...patch } } : current));
  }

  function closeStaffWindow(id: string) {
    setStaffWindows((current) => {
      if (!current[id]) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  function saveStaffPanel(id: string): Promise<boolean> {
    const draft = staffWindows[id];
    if (!draft || draft.saving) return Promise.resolve(false);
    const key = `${id}:staff`;
    updateStaffWindow(id, { saving: true, error: "" });
    return backendJson(`/api/orders/${encodeURIComponent(id)}/staff`, {
      method: "PATCH",
      body: JSON.stringify({ worker_names: draft.workers, supervisor_names: draft.supervisors }),
    })
      .then(() => {
        setCellSaving((current) => withoutKey(current, key));
        setOrders((current) => current.map((order) => order.id === id ? { ...order, operationWorkers: draft.workers, operationSupervisors: draft.supervisors } : order));
        closeStaffWindow(id);
        return true;
      })
      .catch((error) => {
        updateStaffWindow(id, { saving: false, error: error instanceof Error ? error.message : "تعذر حفظ الأسماء" });
        return false;
      });
  }

  function renderSewingSpread() {
    if (sewingLoading && sewingRows.length === 0 && !sewingError) return <LoadingPanel />;
    if (sewingError && sewingRows.length === 0) return <ErrorPanel message={sewingError || "تعذر تحميل البيانات."} />;

    const ordersById = new Map(orders.map((order) => [order.id, order]));
    const rows = sewingRows.map((row) => {
      const shared = ordersById.get(row.id);
      return {
        ...row,
        addedBy: row.addedBy || "مستخدم غير معروف",
        color: shared?.color ?? row.color,
        party: shared?.source_person ?? row.party,
      };
    });
    rows.sort((a,b) => priorityRank(a.id) - priorityRank(b.id));
    const sewingWorkerNames = Array.from(new Set([
      ...workersRegistry.filter((worker) => worker.active).map((worker) => worker.name),
      ...orders.map((order) => order.sewing_worker || ""),
      ...rows.map((row) => row.sewingWorker),
    ])).filter((name) => name.trim().length > 0);

    function saveSewingCell(id: string, patch: { sewing_worker?: string; production_notes?: string; sewing_status?: string }) {
      const key = `${id}:sewing`;
      setCellSaving((current) => ({ ...current, [key]: true }));
      setCellError((current) => withoutKey(current, key));
      backendJson(`/api/orders/${encodeURIComponent(id)}/sewing`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      })
        .then(() => {
          const update: Record<string, unknown> = {};
          if (patch.sewing_worker !== undefined) {
            update.sewing_worker = patch.sewing_worker;
            setSewingRows((current) => current.map((row) => row.id === id ? { ...row, sewingWorker: patch.sewing_worker! } : row));
          }
          if (patch.production_notes !== undefined) {
            update.production_notes = patch.production_notes;
            setSewingRows((current) => current.map((row) => row.id === id ? { ...row, problem: patch.production_notes! } : row));
          }
          if (patch.sewing_status !== undefined) {
            update.sewing_status = patch.sewing_status;
            setSewingRows((current) => current.map((row) => row.id === id ? { ...row, done: patch.sewing_status === "done" } : row));
          }
          setOrders((current) => current.map((order) => order.id === id ? { ...order, ...update } : order));
          setCellSaving((current) => withoutKey(current, key));
        })
        .catch((error) => {
          setCellSaving((current) => withoutKey(current, key));
          setCellError((current) => ({ ...current, [key]: error instanceof Error ? error.message : "تعذر الحفظ" }));
        });
    }

    function sewingCellFeedback(id: string) {
      if (cellSaving[`${id}:sewing`]) return <span className="ws-feedback ws-saving">جارِ الحفظ…</span>;
      const error = cellError[`${id}:sewing`];
      if (error) return <span className="ws-feedback ws-error" title={error}>فشل الحفظ</span>;
      return null;
    }

    const spreadHeaderRow1: Array<{ key: string; label: string; cls?: string; rowSpan?: number; colSpan?: number }> = [
      { key: "priority", label: "الترتيب", cls: "ws-hd", rowSpan: 2 },
      { key: "addedBy", label: "أُضيف بواسطة", cls: "ws-hd ws-hd-user", rowSpan: 2 },
      { key: "deliveryDate", label: "تاريخ التسليم", cls: "ws-hd ws-hd-date", rowSpan: 2 },
      { key: "orderNumber", label: "رقم الأوردر", cls: "ws-hd ws-hd-num", rowSpan: 2 },
      { key: "client", label: "اسم العميل", cls: "ws-hd", rowSpan: 2 },
      { key: "party", label: "طرف", cls: "ws-hd", rowSpan: 2 },
      { key: "type", label: "نوع الأوردر", cls: "ws-hd", rowSpan: 2 },
      { key: "color", label: "اللون", cls: "ws-hd", rowSpan: 2 },
      { key: "logo", label: "اللوجو", cls: "ws-hd ws-hd-logo", rowSpan: 2 },
      { key: "quantity", label: "العدد", cls: "ws-hd ws-hd-qty", rowSpan: 2 },
      { key: "sewingGroup", label: "خياطه", cls: "ws-hd ws-sewing-group", colSpan: 3 },
    ];

    return (
      <div className="ws-screen">
        <h1 className="ws-heading ws-sewing-heading">خياطه</h1>
        <div className="ws-table-wrap">
          <table className="ws-table ws-sewing-table">
            <thead>
              <tr>
                {spreadHeaderRow1.map((col) => (
                  <th key={col.key} className={col.cls} rowSpan={col.rowSpan} colSpan={col.colSpan}>{col.label}</th>
                ))}
              </tr>
              <tr>
                <th className="ws-hd ws-sewing-group">اسم العامل</th>
                <th className="ws-hd ws-sewing-group">مشكله</th>
                <th className="ws-hd ws-sewing-group">انتهى</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <EmptyRow colSpan={13} />}
              {rows.map((row) => (
                <tr key={row.id} className={highlightOrderId === row.id ? "ws-row-highlight" : undefined} data-order-row-id={row.id}>
                  <td className="ws-priority">{priorityRank(row.id) === Number.MAX_SAFE_INTEGER ? "—" : priorityRank(row.id) + 1}{!!row.sewingWorker && !row.done && <small>جاري التشغيل</small>}</td>
                  <td className="ws-user" title={row.addedBy}>{row.addedBy}</td>
                  <td className="ws-date">{row.deliveryDate || ""}</td>
                  <td className="ws-num">{onOrderClick ? <button type="button" className="ws-num-text" onClick={() => onOrderClick(row.id)}>{row.orderNumber}</button> : <span className="ws-num-static">{row.orderNumber}</span>}</td>
                  <td>{row.client}</td>
                  <td>{row.party || "—"}</td>
                  <td>{row.type}</td>
                  <td>{row.color || "—"}</td>
                  <td className="ws-logo">{row.logo || "—"}</td>
                  <td className="ws-qty">{row.quantity || ""}</td>
                  <td className="ws-worker">
                    {workerEditId === row.id ? (
                      <select
                        autoFocus
                        value={row.sewingWorker || ""}
                        onChange={(event) => { saveSewingCell(row.id, { sewing_worker: event.target.value }); setWorkerEditId(null); }}
                        onBlur={() => setWorkerEditId(null)}
                      >
                        <option value="">—</option>
                        {sewingWorkerNames.map((name) => <option key={name} value={name}>{name}</option>)}
                      </select>
                    ) : (
                      <button type="button" className="ws-cell-edit" onClick={() => setWorkerEditId(row.id)}>
                        {row.sewingWorker || "—"}
                      </button>
                    )}
                    {sewingCellFeedback(row.id)}
                  </td>
                  <td className="ws-problem">
                    {problemEditId === row.id ? (
                      <span className="ws-problem-editor">
                        <textarea value={problemDraft} rows={2} onChange={(event) => setProblemDraft(event.target.value)} />
                        <span className="ws-problem-actions">
                          <button type="button" className="ws-btn-save" onClick={() => { saveSewingCell(row.id, { production_notes: problemDraft }); setProblemEditId(null); }}>حفظ</button>
                          <button type="button" className="ws-btn-cancel" onClick={() => setProblemEditId(null)}>إلغاء</button>
                        </span>
                      </span>
                    ) : (
                      <button type="button" className="ws-cell-edit ws-problem-text" onClick={() => { setProblemEditId(row.id); setProblemDraft(row.problem); }}>
                        {row.problem || "أضف مشكلة"}
                      </button>
                    )}
                    {sewingCellFeedback(row.id)}
                  </td>
                  <td className="ws-cell-action">
                    <button type="button" className="ws-cell-edit ws-hd-end" disabled={Boolean(cellSaving[`${row.id}:complete`])} onClick={() => completeProduction(row.id, "sewing")}>الحمد لله انتهى</button>
                    {completionFeedback(row.id)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="ws-lower"><ProductionTools stage="sewing" canReorder={hasPermission(session, "operation.update")} onOrderClick={onOrderClick} onSaved={() => setQueueRefresh(value => value + 1)} />{savedQueue.error && <span role="alert">{savedQueue.error}</span>}
        </div>
      </div>
    );
  }

  function renderPrintingSpread() {
    if (printingLoading && printingRows.length === 0 && !printingError) return <LoadingPanel />;
    if (printingError && printingRows.length === 0) return <ErrorPanel message={printingError || "تعذر تحميل البيانات."} />;

    const ordersById = new Map(orders.map((order) => [order.id, order]));
    const rows = printingRows.map((row) => {
      const shared = ordersById.get(row.id);
      return {
        ...row,
        addedBy: row.addedBy || "مستخدم غير معروف",
        color: shared?.color ?? row.color,
        party: shared?.source_person ?? row.party,
      };
    });
    rows.sort((a,b) => priorityRank(a.id) - priorityRank(b.id));
    const printingWorkerNames = Array.from(new Set([
      ...workersRegistry.filter((worker) => worker.active).map((worker) => worker.name),
      ...orders.map((order) => order.printing_worker || ""),
      ...rows.map((row) => row.printingWorker),
    ])).filter((name) => name.trim().length > 0);

    function savePrintingCell(id: string, patch: { printing_worker?: string; production_notes?: string; printing_status?: string }) {
      const key = `${id}:printing`;
      setCellSaving((current) => ({ ...current, [key]: true }));
      setCellError((current) => withoutKey(current, key));
      backendJson(`/api/orders/${encodeURIComponent(id)}/printing`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      })
        .then(() => {
          const update: Record<string, unknown> = {};
          if (patch.printing_worker !== undefined) {
            update.printing_worker = patch.printing_worker;
            setPrintingRows((current) => current.map((row) => row.id === id ? { ...row, printingWorker: patch.printing_worker! } : row));
          }
          if (patch.production_notes !== undefined) {
            update.production_notes = patch.production_notes;
            setPrintingRows((current) => current.map((row) => row.id === id ? { ...row, problem: patch.production_notes! } : row));
          }
          if (patch.printing_status !== undefined) {
            update.printing_status = patch.printing_status;
            setPrintingRows((current) => current.map((row) => row.id === id ? { ...row, done: patch.printing_status === "done" } : row));
          }
          setOrders((current) => current.map((order) => order.id === id ? { ...order, ...update } : order));
          setCellSaving((current) => withoutKey(current, key));
        })
        .catch((error) => {
          setCellSaving((current) => withoutKey(current, key));
          setCellError((current) => ({ ...current, [key]: error instanceof Error ? error.message : "تعذر الحفظ" }));
        });
    }

    function printingCellFeedback(id: string) {
      if (cellSaving[`${id}:printing`]) return <span className="ws-feedback ws-saving">جارِ الحفظ…</span>;
      const error = cellError[`${id}:printing`];
      if (error) return <span className="ws-feedback ws-error" title={error}>فشل الحفظ</span>;
      return null;
    }

    const spreadHeaderRow1: Array<{ key: string; label: string; cls?: string; rowSpan?: number; colSpan?: number }> = [
      { key: "priority", label: "الترتيب", cls: "ws-hd", rowSpan: 2 },
      { key: "addedBy", label: "أُضيف بواسطة", cls: "ws-hd ws-hd-user", rowSpan: 2 },
      { key: "deliveryDate", label: "تاريخ التسليم", cls: "ws-hd ws-hd-date", rowSpan: 2 },
      { key: "orderNumber", label: "رقم الأوردر", cls: "ws-hd ws-hd-num", rowSpan: 2 },
      { key: "client", label: "اسم العميل", cls: "ws-hd", rowSpan: 2 },
      { key: "party", label: "طرف", cls: "ws-hd", rowSpan: 2 },
      { key: "type", label: "نوع الأوردر", cls: "ws-hd", rowSpan: 2 },
      { key: "color", label: "اللون", cls: "ws-hd", rowSpan: 2 },
      { key: "logo", label: "اللوجو", cls: "ws-hd ws-hd-logo", rowSpan: 2 },
      { key: "quantity", label: "العدد", cls: "ws-hd ws-hd-qty", rowSpan: 2 },
      { key: "printingGroup", label: "طباعه", cls: "ws-hd ws-printing-group", colSpan: 3 },
    ];

    return (
      <div className="ws-screen">
        <h1 className="ws-heading ws-printing-heading">طباعه</h1>
        <div className="ws-table-wrap">
          <table className="ws-table ws-sewing-table">
            <thead>
              <tr>
                {spreadHeaderRow1.map((col) => (
                  <th key={col.key} className={col.cls} rowSpan={col.rowSpan} colSpan={col.colSpan}>{col.label}</th>
                ))}
              </tr>
              <tr>
                <th className="ws-hd ws-printing-group">اسم العامل</th>
                <th className="ws-hd ws-printing-group">مشكله</th>
                <th className="ws-hd ws-printing-group">انتهى</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <EmptyRow colSpan={13} />}
              {rows.map((row) => (
                <tr key={row.id} className={highlightOrderId === row.id ? "ws-row-highlight" : undefined} data-order-row-id={row.id}>
                  <td className="ws-priority">{priorityRank(row.id) === Number.MAX_SAFE_INTEGER ? "—" : priorityRank(row.id) + 1}{!!row.printingWorker && !row.done && <small>جاري التشغيل</small>}</td>
                  <td className="ws-user" title={row.addedBy}>{row.addedBy}</td>
                  <td className="ws-date">{row.deliveryDate || ""}</td>
                  <td className="ws-num">{onOrderClick ? <button type="button" className="ws-num-text" onClick={() => onOrderClick(row.id)}>{row.orderNumber}</button> : <span className="ws-num-static">{row.orderNumber}</span>}</td>
                  <td>{row.client}</td>
                  <td>{row.party || "—"}</td>
                  <td>{row.type}</td>
                  <td>{row.color || "—"}</td>
                  <td className="ws-logo">{row.logo || "—"}</td>
                  <td className="ws-qty">{row.quantity || ""}</td>
                  <td className="ws-worker">
                    {workerEditId === row.id ? (
                      <select
                        autoFocus
                        value={row.printingWorker || ""}
                        onChange={(event) => { savePrintingCell(row.id, { printing_worker: event.target.value }); setWorkerEditId(null); }}
                        onBlur={() => setWorkerEditId(null)}
                      >
                        <option value="">—</option>
                        {printingWorkerNames.map((name) => <option key={name} value={name}>{name}</option>)}
                      </select>
                    ) : (
                      <button type="button" className="ws-cell-edit" onClick={() => setWorkerEditId(row.id)}>
                        {row.printingWorker || "—"}
                      </button>
                    )}
                    {printingCellFeedback(row.id)}
                  </td>
                  <td className="ws-problem">
                    {problemEditId === row.id ? (
                      <span className="ws-problem-editor">
                        <textarea value={problemDraft} rows={2} onChange={(event) => setProblemDraft(event.target.value)} />
                        <span className="ws-problem-actions">
                          <button type="button" className="ws-btn-save" onClick={() => { savePrintingCell(row.id, { production_notes: problemDraft }); setProblemEditId(null); }}>حفظ</button>
                          <button type="button" className="ws-btn-cancel" onClick={() => setProblemEditId(null)}>إلغاء</button>
                        </span>
                      </span>
                    ) : (
                      <button type="button" className="ws-cell-edit ws-problem-text" onClick={() => { setProblemEditId(row.id); setProblemDraft(row.problem); }}>
                        {row.problem || "أضف مشكلة"}
                      </button>
                    )}
                    {printingCellFeedback(row.id)}
                  </td>
                  <td className="ws-cell-action">
                    <button type="button" className="ws-cell-edit ws-hd-end" disabled={Boolean(cellSaving[`${row.id}:complete`])} onClick={() => completeProduction(row.id, "printing")}>الحمد لله انتهى</button>
                    {completionFeedback(row.id)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="ws-lower"><ProductionTools stage="printing" canReorder={hasPermission(session, "operation.update")} onOrderClick={onOrderClick} onSaved={() => setQueueRefresh(value => value + 1)} />{savedQueue.error && <span role="alert">{savedQueue.error}</span>}
        </div>
      </div>
    );
  }

  function renderFinishingSpread() {
    if (finishingLoading && finishingRows.length === 0 && !finishingError) return <LoadingPanel />;
    if (finishingError && finishingRows.length === 0) return <ErrorPanel message={finishingError || "تعذر تحميل البيانات."} />;

    const ordersById = new Map(orders.map((order) => [order.id, order]));
    const rows = finishingRows.map((row) => {
      const shared = ordersById.get(row.id);
      return {
        ...row,
        addedBy: row.addedBy || "مستخدم غير معروف",
        color: shared?.color ?? row.color,
        party: shared?.source_person ?? row.party,
      };
    });
    const finishingWorkerNames = Array.from(new Set([
      ...workersRegistry.filter((worker) => worker.active).map((worker) => worker.name),
      ...orders.map((order) => order.finishing_worker || ""),
      ...rows.map((row) => row.finishingWorker),
    ])).filter((name) => name.trim().length > 0);

    function saveFinishingCell(id: string, patch: { finishing_worker?: string; finishing_notes?: string; finishing_status?: string; work_stage?: "finishing" | "completed"; status?: "SENT_TO_FINISH" | "FINISH_DONE" | "READY" }) {
      const key = `${id}:finishing`;
      setCellSaving((current) => ({ ...current, [key]: true }));
      setCellError((current) => withoutKey(current, key));
      backendJson(`/api/orders/${encodeURIComponent(id)}/finishing`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      })
        .then(() => {
          const update: Record<string, unknown> = {};
          if (patch.finishing_worker !== undefined) {
            update.finishing_worker = patch.finishing_worker;
            setFinishingRows((current) => current.map((row) => row.id === id ? { ...row, finishingWorker: patch.finishing_worker! } : row));
          }
          if (patch.finishing_notes !== undefined) {
            update.finishing_notes = patch.finishing_notes;
            setFinishingRows((current) => current.map((row) => row.id === id ? { ...row, problem: patch.finishing_notes! } : row));
          }
          if (patch.finishing_status !== undefined) {
            update.finishing_status = patch.finishing_status === "done" ? "تم" : patch.finishing_status;
            setFinishingRows((current) => current.map((row) => row.id === id ? { ...row, done: patch.finishing_status === "done", ready: patch.finishing_status === "done" ? true : row.ready } : row));
          }
          if (patch.work_stage !== undefined) update.workStage = patch.work_stage;
          if (patch.status !== undefined) update.order_status = patch.status === "READY" ? "جاهز" : patch.status as unknown as OrderStatus;
          setOrders((current) => current.map((order) => order.id === id ? { ...order, ...update } : order));
          // Finishing complete: drop it from the active التشطيب queue and confirm
          // with a non-blocking toast. The order stays in متابعة أوردرات (now shown
          // as "تم الانتهاء") with all its data; the user stays on this page.
          if (patch.work_stage === "completed") {
            setFinishingRows((current) => current.filter((row) => row.id !== id));
            showToast("تم الانتهاء من الأوردر بحمد الله");
          }
          setCellSaving((current) => withoutKey(current, key));
        })
        .catch((error) => {
          setCellSaving((current) => withoutKey(current, key));
          setCellError((current) => ({ ...current, [key]: error instanceof Error ? error.message : "تعذر الحفظ" }));
        });
    }

    function finishingCellFeedback(id: string) {
      if (cellSaving[`${id}:finishing`]) return <span className="ws-feedback ws-saving">جارِ الحفظ…</span>;
      const error = cellError[`${id}:finishing`];
      if (error) return <span className="ws-feedback ws-error" title={error}>فشل الحفظ</span>;
      return null;
    }

    const finishingHeaders = [
      { key: "addedBy", label: "أُضيف بواسطة", cls: "ws-hd ws-hd-user" },
      { key: "orderNumber", label: "رقم الأوردر", cls: "ws-hd ws-hd-num" },
      { key: "deliveryDate", label: "تاريخ التسليم", cls: "ws-hd ws-hd-date" },
      { key: "client", label: "اسم العميل", cls: "ws-hd" },
      { key: "party", label: "طرف", cls: "ws-hd" },
      { key: "type", label: "نوع الأوردر", cls: "ws-hd" },
      { key: "color", label: "اللون", cls: "ws-hd" },
      { key: "logo", label: "اللوجو", cls: "ws-hd ws-hd-logo" },
      { key: "quantity", label: "العدد", cls: "ws-hd ws-hd-qty" },
      { key: "worker", label: "اسم العامل", cls: "ws-hd" },
      { key: "problem", label: "مشكله", cls: "ws-hd" },
      { key: "done", label: "انتهى", cls: "ws-hd ws-hd-end" },
      ...(hasPermission(session, "finishing.print") ? [{ key: "printLabel", label: "طباعة 10×10", cls: "ws-hd" }] : []),
    ];

    return (
      <div className="ws-screen">
        <h1 className="ws-heading ws-finishing-heading">التشطيب</h1>
        <div className="ws-table-wrap ws-finishing-table-wrap">
          <table className="ws-table ws-finishing-table">
            <thead>
              <tr>
                {finishingHeaders.map((col) => (
                  <th key={col.key} className={col.cls}>{col.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && upcomingRows.length === 0 && <EmptyRow colSpan={finishingHeaders.length} />}
              {rows.map((row) => (
                <tr key={row.id} className={highlightOrderId === row.id ? "ws-row-highlight" : undefined} data-order-row-id={row.id}>
                  <td className="ws-user" title={row.addedBy}>{row.addedBy}</td>
                  <td className="ws-num">{onOrderClick ? <button type="button" className="ws-num-text" onClick={() => onOrderClick(row.id)}>{row.orderNumber}</button> : <span className="ws-num-static">{row.orderNumber}</span>}</td>
                  <td className="ws-date">{row.deliveryDate || ""}</td>
                  <td>{row.client}</td>
                  <td>{row.party || "—"}</td>
                  <td>{row.type}</td>
                  <td>{row.color || "—"}</td>
                  <td className="ws-logo">{row.logo || "—"}</td>
                  <td className="ws-qty">{row.quantity || ""}</td>
                  <td className="ws-worker">
                    {workerEditId === row.id ? (
                      <select
                        autoFocus
                        value={row.finishingWorker || ""}
                        onChange={(event) => { saveFinishingCell(row.id, { finishing_worker: event.target.value }); setWorkerEditId(null); }}
                        onBlur={() => setWorkerEditId(null)}
                      >
                        <option value="">—</option>
                        {finishingWorkerNames.map((name) => <option key={name} value={name}>{name}</option>)}
                      </select>
                    ) : (
                      <button type="button" className="ws-cell-edit" onClick={() => setWorkerEditId(row.id)}>
                        {row.finishingWorker || "—"}
                      </button>
                    )}
                    {finishingCellFeedback(row.id)}
                  </td>
                  <td className="ws-problem">
                    {problemEditId === row.id ? (
                      <span className="ws-problem-editor">
                        <textarea value={problemDraft} rows={2} onChange={(event) => setProblemDraft(event.target.value)} />
                        <span className="ws-problem-actions">
                          <button type="button" className="ws-btn-save" onClick={() => { saveFinishingCell(row.id, { finishing_notes: problemDraft }); setProblemEditId(null); }}>حفظ</button>
                          <button type="button" className="ws-btn-cancel" onClick={() => setProblemEditId(null)}>إلغاء</button>
                        </span>
                      </span>
                    ) : (
                      <button type="button" className="ws-cell-edit ws-problem-text" onClick={() => { setProblemEditId(row.id); setProblemDraft(row.problem); }}>
                        {row.problem || "أضف مشكلة"}
                      </button>
                    )}
                    {finishingCellFeedback(row.id)}
                  </td>
                  <td className="ws-cell-action">
                    {row.done ? (
                      <span className="ws-tam-on ws-sewing-done">تم</span>
                    ) : (
                      <button type="button" className="ws-cell-edit ws-hd-end" disabled={Boolean(cellSaving[`${row.id}:finishing`])} onClick={() => saveFinishingCell(row.id, { finishing_status: "done", work_stage: "completed", status: "READY" })}>إنهاء</button>
                    )}
                    {finishingCellFeedback(row.id)}
                  </td>
                  {hasPermission(session, "finishing.print") && <td className="ws-cell-action"><button type="button" className="ghost-btn compact finishing-label-print" aria-label={`طباعة ليبل 10×10 للأوردر ${row.orderNumber}`} onClick={() => void printFinishingLabel(row.id)}><Printer size={14} /> طباعة 10×10</button></td>}
                </tr>
              ))}
              {upcomingRows.filter((row) => !rows.some((current) => current.id === row.id)).map((row) => (
                <tr key={row.id} className="ws-row-pending" data-order-row-id={row.id} title="الأوردر ما زال في التشغيل">
                  <td className="ws-user" title={row.addedBy}>{row.addedBy}</td>
                  <td className="ws-num"><span className="ws-num-static">{row.orderNumber}</span></td>
                  <td className="ws-date">{row.deliveryDate || ""}</td>
                  <td>{row.client}</td>
                  <td>{row.party || "—"}</td>
                  <td>{row.type}</td>
                  <td>{row.color || "—"}</td>
                  <td className="ws-logo">{row.logo || "—"}</td>
                  <td className="ws-qty">{row.quantity || ""}</td>
                  <td className="ws-worker"><button type="button" className="ws-cell-edit" disabled>—</button></td>
                  <td className="ws-problem"><button type="button" className="ws-cell-edit ws-problem-text" disabled>أضف مشكلة</button></td>
                  <td className="ws-cell-action"><span className="ws-pending-label">قيد التنفيذ</span></td>
                  {hasPermission(session, "finishing.print") && <td className="ws-cell-action"><button type="button" className="ghost-btn compact finishing-label-print" disabled><Printer size={14} /> طباعة 10×10</button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  function renderWorkerSpread() {
    if (embroideryOrders === null && !embroideryError) return <LoadingPanel />;
    if (embroideryOrders === null) return <ErrorPanel message={embroideryError} />;
    const localRows = embroideryOrders;
    const baseRows: WorkerSpreadRow[] = localRows.map(workerRowFromOrder);

    // One consistent source: اللون/طرف come from the shared order record when it is
    // loaded, so edits made in متابعة أوردرات show here too.
    const ordersById = new Map(orders.map((order) => [order.id, order]));
    const rows = baseRows.map((row) => {
      const shared = ordersById.get(row.id);
      return {
        ...row,
        addedBy: row.addedBy || "مستخدم غير معروف",
        color: shared?.color ?? row.color,
        party: shared?.source_person ?? row.party,
        machine: machineOverrides[row.id] ?? row.machine,
        worker: workerOverrides[row.id] ?? row.worker,
        problem: problemOverrides[row.id] ?? row.problem,
        started: statusOverrides[row.id]?.started ?? row.started,
        finished: statusOverrides[row.id]?.finished ?? row.finished,
      };
    });
    const workerNames = Array.from(new Set([
      ...workersRegistry.filter((worker) => worker.active).map((worker) => worker.name),
      ...orders.map((order) => order.worker_name || ""),
      ...baseRows.map((row) => row.worker),
    ])).filter((name) => name.trim().length > 0);
    const machineDropdownOptions = machines.length > 0
      ? [...machines].sort((a, b) => a.position - b.position).filter((m) => m.active).map((m) => m.name)
      : machineOptions;
    let visibleRows = [...rows];
    if (spreadSort) {
      const { key, dir } = spreadSort;
      const sign = dir === "asc" ? 1 : -1;
      visibleRows = [...visibleRows].sort((a, b) => {
        const av = String((a as unknown as Record<string, unknown>)[key] ?? "");
        const bv = String((b as unknown as Record<string, unknown>)[key] ?? "");
        const an = Number(av);
        const bn = Number(bv);
        if (av !== "" && bv !== "" && !Number.isNaN(an) && !Number.isNaN(bn)) return (an - bn) * sign;
        return av.localeCompare(bv, "ar") * sign;
      });
    }

    function staffOrderForRow(id: string): Order | null {
      return localRows.find((order) => order.id === id) || orders.find((order) => order.id === id) || null;
    }

    function cycleSort(key: string) {
      if (!spreadSort || spreadSort.key !== key) setSpreadSort({ key, dir: "asc" });
      else if (spreadSort.dir === "asc") setSpreadSort({ key, dir: "desc" });
      else setSpreadSort(null);
    }

    function sortIndicator(key: string) {
      if (!spreadSort || spreadSort.key !== key) return "";
      return spreadSort.dir === "asc" ? " ↑" : " ↓";
    }

    function saveMachine(id: string, machine: string) {
      const key = `${id}:machine`;
      setMachineOverrides((current) => ({ ...current, [id]: machine }));
      setCellSaving((current) => ({ ...current, [key]: true }));
      setCellError((current) => withoutKey(current, key));
      backendJson(`/api/orders/${encodeURIComponent(id)}/machine`, {
        method: "PATCH",
        body: JSON.stringify({ machine_name: machine }),
      })
        .then(() => {
          setOrders((current) => current.map((order) => order.id === id ? { ...order, machineName: machine } : order));
          setCellSaving((current) => withoutKey(current, key));
        })
        .catch((error) => {
          setMachineOverrides((current) => withoutKey(current, id));
          setCellSaving((current) => withoutKey(current, key));
          setCellError((current) => ({ ...current, [key]: error instanceof Error ? error.message : "تعذر حفظ الماكينة" }));
        });
    }

    function saveWorker(id: string, name: string) {
      setWorkerEditId(null);
      const key = `${id}:worker`;
      setCellSaving((current) => ({ ...current, [key]: true }));
      setCellError((current) => withoutKey(current, key));
      backendJson(`/api/orders/${encodeURIComponent(id)}/worker`, {
        method: "PATCH",
        body: JSON.stringify({ worker_name: name }),
      })
        .then(() => {
          setWorkerOverrides((current) => ({ ...current, [id]: name }));
          setOrders((current) => current.map((order) => order.id === id ? { ...order, worker_name: name } : order));
          setCellSaving((current) => withoutKey(current, key));
        })
        .catch((error) => {
          setCellSaving((current) => withoutKey(current, key));
          setCellError((current) => ({ ...current, [key]: error instanceof Error ? error.message : "تعذر حفظ العامل" }));
        });
    }

    function saveProblem(id: string) {
      const value = problemDraft;
      setProblemEditId(null);
      const key = `${id}:problem`;
      setCellSaving((current) => ({ ...current, [key]: true }));
      setCellError((current) => withoutKey(current, key));
      backendJson(`/api/orders/${encodeURIComponent(id)}/problem`, {
        method: "PATCH",
        body: JSON.stringify({ production_notes: value }),
      })
        .then(() => {
          setProblemOverrides((current) => ({ ...current, [id]: value }));
          setOrders((current) => current.map((order) => order.id === id ? { ...order, production_notes: value } : order));
          setCellSaving((current) => withoutKey(current, key));
        })
        .catch((error) => {
          setCellSaving((current) => withoutKey(current, key));
          setCellError((current) => ({ ...current, [key]: error instanceof Error ? error.message : "تعذر حفظ المشكلة" }));
        });
    }

    function saveStatus(id: string, nextStatus: string, field: "started" | "finished") {
      const key = `${id}:${field}`;
      const desired = field === "started" ? nextStatus !== "SENT_TO_WORKER" : nextStatus === "WORKER_DONE";
      setCellSaving((current) => ({ ...current, [key]: true }));
      setCellError((current) => withoutKey(current, key));
      backendJson(`/api/orders/${encodeURIComponent(id)}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      })
        .then(() => {
          setStatusOverrides((current) => ({ ...current, [id]: { ...current[id], [field]: desired } }));
          setOrders((current) => current.map((order) => order.id === id ? applyBackendStatus(order, nextStatus) : order));
          if (nextStatus === "WORKER_DONE") {
            setEmbroideryOrders(current=>current?.filter(order=>order.id!==id)??null);
            publishProductionChange(id);
            // The order moves to the finishing stage (applyBackendStatus), so it
            // leaves this list and shows in التشطيب on its own. Stay on التشغيل and
            // confirm with a non-blocking toast instead of navigating away.
            onFinished?.(id);
            showToast("تم إنهاء التشغيل وتحويل الأوردر إلى التشطيب بحمد الله");
          }
          setCellSaving((current) => withoutKey(current, key));
        })
        .catch((error) => {
          setCellSaving((current) => withoutKey(current, key));
          setCellError((current) => ({ ...current, [key]: error instanceof Error ? error.message : "تعذر حفظ الحالة" }));
        });
    }

    function cellFeedback(id: string, field: string) {
      if (cellSaving[`${id}:${field}`]) return <span className="ws-feedback ws-saving">جارِ الحفظ…</span>;
      const error = cellError[`${id}:${field}`];
      if (error) return <span className="ws-feedback ws-error" title={error}>فشل الحفظ</span>;
      return null;
    }

    function toggleStaffName(id: string, field: "workers" | "supervisors", name: string) {
      setStaffWindows((all) => {
        const draft = all[id];
        if (!draft) return all;
        const list = draft[field];
        return { ...all, [id]: { ...draft, [field]: list.includes(name) ? list.filter((item) => item !== name) : [...list, name] } };
      });
    }

    function renderStaffPanels() {
      return Object.entries(staffWindows).map(([id, draft]) => {
        const current = staffOrderForRow(id);
        if (!current) return null;
        const allWorkers = Array.from(new Set([...workerNameOptions(), ...(current.operationWorkers ?? [])])).filter((name) => name.trim().length > 0);
        const allSupervisors = Array.from(new Set([...supervisorNameOptions(), ...(current.operationSupervisors ?? [])])).filter((name) => name.trim().length > 0);
        return (
          <DraggableDialog
            key={id}
            dialogClassName="ws-staff-panel"
            headClassName="ws-staff-panel-head"
            closeClassName="ws-staff-close"
            ariaLabel={`العمال والمشرفين للأوردر ${current.order_number}`}
            onClose={() => closeStaffWindow(id)}
            title={<h3>العمال والمشرفين · أوردر {current.order_number}</h3>}
            dirty={!sameNames(draft.workers, current.operationWorkers ?? []) || !sameNames(draft.supervisors, current.operationSupervisors ?? [])}
            onSave={() => saveStaffPanel(id)}
          >
            <div className="ws-staff-meta">
              <span><strong>العميل:</strong> {current.client_name}</span>
              <span><strong>الطرف:</strong> {current.source_person}</span>
              <span><strong>النوع:</strong> {current.order_type || current.productName || ""}</span>
              <span><strong>العدد:</strong> {current.quantity}</span>
              <span><strong>تاريخ التسليم:</strong> {formatDisplayDate(current.delivery_date)}</span>
              <span><strong>الماكينة:</strong> {current.machineName || "—"}</span>
            </div>
            {draft.error && <div className="ws-staff-error">{draft.error}</div>}
            <div className="ws-staff-section ws-staff-workers">
              <h4>أسماء العمال</h4>
              {allWorkers.length === 0 ? (
                <p className="ws-staff-empty">لا يوجد عمال متاحون</p>
              ) : (
                <div className="ws-staff-options">
                  {allWorkers.map((name) => (
                    <label key={name} className={`ws-staff-option${draft.workers.includes(name) ? " ws-staff-checked" : ""}`}>
                      <input type="checkbox" checked={draft.workers.includes(name)} onChange={() => toggleStaffName(id, "workers", name)} />
                      <span>{name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            <div className="ws-staff-section ws-staff-supervisors">
              <h4>أسماء المشرفين</h4>
              {allSupervisors.length === 0 ? (
                <p className="ws-staff-empty">لا يوجد مشرفون متاحون</p>
              ) : (
                <div className="ws-staff-options">
                  {allSupervisors.map((name) => (
                    <label key={name} className={`ws-staff-option${draft.supervisors.includes(name) ? " ws-staff-checked" : ""}`}>
                      <input type="checkbox" checked={draft.supervisors.includes(name)} onChange={() => toggleStaffName(id, "supervisors", name)} />
                      <span>{name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            <div className="ws-staff-panel-actions">
              <button type="button" className="ws-btn-save" disabled={draft.saving} onClick={() => void saveStaffPanel(id)}>
                {draft.saving ? "جارِ الحفظ…" : "حفظ"}
              </button>
              <button type="button" className="ws-btn-cancel" onClick={() => closeStaffWindow(id)}>إلغاء</button>
            </div>
          </DraggableDialog>
        );
      });
    }

    const spreadHeaderRow1: Array<{ key: string; label: string; cls?: string; rowSpan?: number; colSpan?: number; onClick?: boolean }> = [
      { key: "addedBy", label: "أُضيف بواسطة", cls: "ws-hd ws-hd-user", rowSpan: 2 },
      { key: "deliveryDate", label: "تاريخ التسليم", cls: "ws-hd ws-hd-date", rowSpan: 2 },
      { key: "orderNumber", label: "رقم الأوردر", cls: "ws-hd ws-hd-num", rowSpan: 2 },
      { key: "client", label: "اسم العميل", cls: "ws-hd", rowSpan: 2 },
      { key: "party", label: "طرف", cls: "ws-hd", rowSpan: 2 },
      { key: "type", label: "نوع الأوردر", cls: "ws-hd", rowSpan: 2 },
      { key: "color", label: "اللون", cls: "ws-hd", rowSpan: 2 },
      { key: "logo", label: "اللوجو", cls: "ws-hd ws-hd-logo", rowSpan: 2 },
      { key: "quantity", label: "العدد", cls: "ws-hd ws-hd-qty", rowSpan: 2 },
      { key: "machine", label: "المكنه المقترحه", cls: "ws-hd ws-hd-machine", rowSpan: 2 },
      { key: "operation", label: "التشغيل", cls: "ws-hd ws-hd-op", colSpan: 4 },
    ];

    return (
      <div className="ws-screen">
        <h1 className="ws-heading">التشغيل</h1>
        <div className="ws-table-wrap" ref={wsWrapRef}>
          <table className="ws-table">
            <thead>
              <tr>
                {spreadHeaderRow1.map((col) => (
                  <th key={col.key} className={col.cls} rowSpan={col.rowSpan} colSpan={col.colSpan}
                      onClick={col.key !== "operation" ? () => cycleSort(col.key) : undefined}>
                    {col.label}{col.key !== "operation" ? sortIndicator(col.key) : ""}
                  </th>
                ))}
              </tr>
              <tr>
                <th className="ws-hd ws-worker" onClick={() => cycleSort("worker")}>اسم العامل{sortIndicator("worker")}</th>
                <th className="ws-hd ws-bad" onClick={() => cycleSort("started")}>بدء{sortIndicator("started")}</th>
                <th className="ws-hd ws-problem" onClick={() => cycleSort("problem")}>مشكله{sortIndicator("problem")}</th>
                <th className="ws-hd ws-hd-end" onClick={() => cycleSort("finished")}>انتهى{sortIndicator("finished")}</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.length === 0 && <EmptyRow colSpan={14} />}
              {visibleRows.map((row) => (
                <tr key={row.id} className={highlightOrderId === row.id ? "ws-row-highlight" : undefined} data-order-row-id={row.id}>
                  <td className="ws-user" title={row.addedBy}>{row.addedBy}</td>
                  <td className="ws-date">{row.deliveryDate || ""}</td>
                  <td className="ws-num">{onOrderClick ? <button type="button" className="ws-num-text" onClick={() => onOrderClick(row.id)}>{row.orderNumber}</button> : <span className="ws-num-static">{row.orderNumber}</span>}</td>
                  <td>{row.client}</td>
                  <td>{row.party || "—"}</td>
                  <td>{row.type}</td>
                  <td>{row.color || "—"}</td>
                  <td className="ws-logo">{row.logo || "—"}</td>
                  <td className="ws-qty">{row.quantity || ""}</td>
                  <td className="ws-machine">
                    <select value={row.machine} onChange={(event) => saveMachine(row.id, event.target.value)}>
                      <option value="">—</option>
                      {machineDropdownOptions.map((machine) => <option key={machine} value={machine}>{machine}</option>)}
                    </select>
                    {cellFeedback(row.id, "machine")}
                  </td>
                  <td className="ws-worker">
                    <select
                      value={row.worker || ""}
                      disabled={Boolean(cellSaving[`${row.id}:worker`])}
                      onChange={(event) => saveWorker(row.id, event.target.value)}
                    >
                      <option value="">—</option>
                      {/* Keep a saved worker visible even if they were later deactivated/removed. */}
                      {row.worker && !workerNames.includes(row.worker) ? <option value={row.worker}>{row.worker}</option> : null}
                      {workerNames.map((name) => <option key={name} value={name}>{name}</option>)}
                    </select>
                    <button
                      type="button"
                      className="ws-staff-btn"
                      onClick={() => { const order = staffOrderForRow(row.id); if (order) openStaffPanel(order); }}
                      aria-label={`العمال والمشرفين للأوردر ${row.orderNumber}`}
                      title="العمال والمشرفين"
                    >
                      <Users size={13} />
                    </button>
                    {cellFeedback(row.id, "worker")}
                  </td>
                  <td className={`ws-cell-action${row.started ? " ws-tam-on" : ""}`}>
                    <button type="button" className="ws-cell-edit" onClick={() => saveStatus(row.id, row.started ? "SENT_TO_WORKER" : "WORKER_STARTED", "started")}>{row.started ? "نبدأ بسم الله" : "بدء"}</button>
                  </td>
                  <td className="ws-problem">
                    {problemEditId === row.id ? (
                      <span className="ws-problem-editor">
                        <textarea value={problemDraft} rows={2} onChange={(event) => setProblemDraft(event.target.value)} />
                        <span className="ws-problem-actions">
                          <button type="button" className="ws-btn-save" onClick={() => saveProblem(row.id)}>حفظ</button>
                          <button type="button" className="ws-btn-cancel" onClick={() => setProblemEditId(null)}>إلغاء</button>
                        </span>
                      </span>
                    ) : (
                      <button type="button" className="ws-cell-edit ws-problem-text" onClick={() => { setProblemEditId(row.id); setProblemDraft(row.problem); }}>
                        {row.problem || "أضف مشكلة"}
                      </button>
                    )}
                    {cellFeedback(row.id, "problem")}
                  </td>
                  <td className="ws-cell-action">
                    <button type="button" className="ws-cell-edit ws-hd-end" disabled={row.finished || Boolean(cellSaving[`${row.id}:finished`])} onClick={() => saveStatus(row.id, "WORKER_DONE", "finished")}>الحمد لله انتهى</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="ws-lower">
          <ProductionTools stage="embroidery" canReorder={false} onOrderClick={onOrderClick} onSaved={() => setQueueRefresh(value => value + 1)} />
          {onDistribute && (
            <button type="button" className="ws-distribute-btn" onClick={onDistribute}>توزيع مكن</button>
          )}
        </div>
        {renderStaffPanels()}
      </div>
    );
  }

  if (!body) {
    body = (
      <div className="stack orders-classic-list">
        {editing && <OrderForm initial={editing} onSave={save} onCancel={() => setEditing(null)} />}
        {gotoNotice && <div className="notice">{gotoNotice}</div>}
        {!queue && (
          <div className="orders-range-filter" role="group" aria-label="تصفية حسب التاريخ">
            <label>
              <span>التاريخ</span>
              <select value={rangeField} onChange={(event) => setRangeField(event.target.value as "delivery" | "created")}>
                <option value="delivery">تاريخ التسليم</option>
                <option value="created">تاريخ عمل الأوردر</option>
              </select>
            </label>
            <label>
              <span>من</span>
              <input type="date" value={rangeFrom} max={rangeTo || undefined} onChange={(event) => setRangeFrom(normalizeDigitsToEnglish(event.target.value))} />
            </label>
            <label>
              <span>إلى</span>
              <input type="date" value={rangeTo} min={rangeFrom || undefined} onChange={(event) => setRangeTo(normalizeDigitsToEnglish(event.target.value))} />
            </label>
            {(rangeFrom || rangeTo) && <button type="button" className="ghost-btn compact" onClick={() => { setRangeFrom(""); setRangeTo(""); }}>مسح التاريخ</button>}
            <small className="muted">{formatNumber(filtered.length)} أوردر</small>
          </div>
        )}
        <OrdersInfiniteList
          headers={renderOrdersListHeaders(queue === "finish" ? finishListHeaders : queue ? undefined : trackingListHeaders)}
          columns={colWidthsFor(queue === "finish" ? finishListHeaders : queue ? ordersListHeaders : trackingListHeaders)}
          rows={filtered.slice(0, rowLimit).map((order) => queue === "finish"
            ? <FinishOrdersListRow key={order.id} order={order} highlight={highlightOrderId === order.id} onCustomerClick={onCustomerClick} onOrderClick={onOrderClick} />
            : <OrdersListRow key={order.id} order={order} highlight={highlightOrderId === order.id} onCustomerClick={onCustomerClick} onOrderClick={onOrderClick} />)}
          total={filtered.length}
          colSpan={queue === "finish" ? finishListHeaders.length : queue ? ordersListHeaders.length : trackingListHeaders.length}
          rowLimit={rowLimit}
          onLoadMore={() => setRowLimit((value) => value + 100)}
          empty={filtered.length === 0}
        />
      </div>
    );
  }

  return (
    <>
      {body}
    </>
  );
}

export function SearchPage({ orders, setOrders, session, onCustomerClick, onOrderClick, goToOrderId, onGoToOrderHandled }: { orders: Order[]; setOrders: React.Dispatch<React.SetStateAction<Order[]>>; session: Session; onCustomerClick?: (code: string, name: string) => void; onOrderClick?: (orderId: string) => void; goToOrderId?: string | null; onGoToOrderHandled?: () => void }) {
  return <OrdersPage orders={orders} setOrders={setOrders} session={session} goToOrderId={goToOrderId} onGoToOrderHandled={onGoToOrderHandled} onCustomerClick={onCustomerClick} onOrderClick={onOrderClick} />;
}
