import { buildOrderPrintHtml } from "../lib/orderPrint";
import { PopupWindowControls } from "../components/PopupWindowControls";
import { creatorName as orderCreatedBy } from "../lib/creatorName";
import { useEffect, useMemo, useRef, useState } from "react";
import { BadgeInfo, Building2, Calendar, CheckCircle, CircleDollarSign, ClipboardList, Clock, Copy, FilePlus, FileText, Image, Mail, MapPin, PackagePlus, Phone, Plus, Printer, Send, Truck, User, XCircle } from "lucide-react";
import { formatDateArabic, formatDateTimeEnglish, formatMoney } from "../utils/formatters";
import { AttachmentImage, Customer, Order, OrderStatus, Session, View, WorkStage, addAudit, calculate, listBadgeClass, loadAudit, normalizedFinishingStatus, normalizedOperationStatus, orderQrPng, orderStatusLabel } from "./shared";

export const paymentMethods = [
  { value: "cash", label: "نقدي" },
  { value: "bank_transfer", label: "تحويل بنكي" },
  { value: "instapay", label: "إنستاباي" },
  { value: "wallet", label: "محفظة إلكترونية" },
  { value: "deferred", label: "آجل" },
  { value: "other", label: "أخرى" },
] as const;

export const materialStatusOptions = [
  { value: "available", label: "متوفرة" },
  { value: "unavailable", label: "غير متوفرة" },
] as const;

export function printOrderDocument(order: Order, _session?: Session | null) {
  void printOrderClean(order);
}

export async function printableImageSource(url: string): Promise<string> {
  if (!url) return "";
  if (url.startsWith("data:")) return url;
  if (url.startsWith("blob:")) {
    try {
      const blob = await (await fetch(url)).blob();
      return await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => resolve("");
        reader.readAsDataURL(blob);
      });
    } catch {
      return "";
    }
  }
  return url;
}

/** Print the order and its operating methods on A4 paper. */
export async function printOrderClean(order: Order) {
  // Open while handling the click, before awaiting image/QR preparation.
  const popup = window.open("", "_blank", "width=920,height=1000");
  if (!popup) return;
  popup.document.write('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>طباعة الأوردر</title><body>جارٍ تجهيز الأوردر للطباعة…</body></html>');
  popup.document.close();
  const [qr, operationItems] = await Promise.all([
    orderQrPng(order, 320).catch(() => ""),
    Promise.all((order.operationItems || []).map(async item => {
      let stitches = item.stitches;
      if (item.workOrderImage && stitches === undefined && !item.stitchesRead) {
        try {
          const {readStitches} = await import("../lib/stitchOcr");
          stitches = (await readStitches(item.workOrderImage)) ?? undefined;
        } catch { /* Leave unreadable rather than printing a guessed count. */ }
      }
      return {...item, stitches,
        workOrderImage: await printableImageSource(item.workOrderImage),
        logoImage: await printableImageSource(item.logoImage),
      };
    })),
  ]);
  if (popup.closed) return;
  popup.document.open();
  popup.document.write(buildOrderPrintHtml({ ...order, operationItems }, qr));
  popup.document.close();
  popup.focus();
}

export function OrderDetailsDrawer({ open, onClose, order, customers, setOrders, session, setView, onCustomerClick }: {
  open: boolean;
  onClose: () => void;
  order: Order | null;
  customers: Customer[];
  setOrders: React.Dispatch<React.SetStateAction<Order[]>>;
  session: Session;
  setView: (view: View) => void;
  onCustomerClick?: (code: string, name: string) => void;
}) {
  const [notesExpanded, setNotesExpanded] = useState(true);
  const drawerRef = useRef<HTMLDivElement>(null);

  const customer = useMemo(() => {
    if (!order || !customers.length) return null;
    return customers.find((c) => c.client_code === order.client_code) || null;
  }, [order, customers]);

  const auditEntries = useMemo(() => {
    if (!order) return [];
    return loadAudit().filter((e) => e.entity_type === "orders" && e.entity_id === order.id);
  }, [order]);

  const paymentLabel = (v?: string) => paymentMethods.find((m) => m.value === v)?.label || v || "--";
  const materialLabel = (v?: string) => materialStatusOptions.find((m) => m.value === v)?.label || v || "--";

  const timeline = useMemo(() => {
    if (!order) return [];
    const events: Array<{ label: string; time?: string; active: boolean }> = [];
    const s = order.order_status;
    const ws = order.workStage;
    const created = order.created_at;
    const updated = order.updated_at;
    events.push({ label: "تم إنشاء الأوردر", time: created, active: true });
    if (ws === "operation" || ws === "finishing" || ws === "completed") events.push({ label: "بدأ التشغيل", time: created, active: true });
    else events.push({ label: "بدأ التشغيل", active: false });
    if (normalizedOperationStatus(order.operation_status) === "تم") events.push({ label: "انتهى التشغيل", time: updated, active: true });
    else events.push({ label: "انتهى التشغيل", active: false });
    if (ws === "finishing" || ws === "completed") events.push({ label: "بدأ التشطيب", time: updated, active: true });
    else events.push({ label: "بدأ التشطيب", active: false });
    if (normalizedFinishingStatus(order.finishing_status) === "تم") events.push({ label: "انتهى التشطيب", time: updated, active: true });
    else events.push({ label: "انتهى التشطيب", active: false });
    if (s === "جاهز" || s === "تم التسليم") events.push({ label: "جاهز", time: updated, active: true });
    else events.push({ label: "جاهز", active: false });
    if (s === "تم التسليم") events.push({ label: "تم التسليم", time: updated, active: true });
    else events.push({ label: "تم التسليم", active: false });
    if (s === "مشكلة جودة") events.push({ label: "مشكلة جودة", time: updated, active: true });
    return events;
  }, [order]);

  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);

  useEffect(() => {
    if (open) { document.body.style.overflow = "hidden"; drawerRef.current?.focus(); }
    else document.body.style.overflow = "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  if (!open || !order) return null;

  const op = normalizedOperationStatus(order.operation_status);
  const fn = normalizedFinishingStatus(order.finishing_status);
  const operationItems = order.operationItems || [];
  const logoImages = operationItems.filter((i) => i.logoImage).map((i) => ({ src: i.logoImage, name: i.logoFileName || "شكل توضيحي", method: i.method }));
  const workImages = operationItems.filter((i) => i.workOrderImage).map((i) => ({ src: i.workOrderImage, name: i.workOrderFileName || "أمر شغل", method: i.method }));
  const hasImages = logoImages.length > 0 || workImages.length > 0;

  return (
    <>
      <div className="cd-overlay" onClick={onClose} aria-hidden="true" />
      <div className={`cd-drawer od-drawer${open ? " cd-open" : ""}`} ref={drawerRef} role="dialog" aria-modal="true" aria-label={`تفاصيل الأوردر ${order.order_number}`} tabIndex={-1}><PopupWindowControls onClose={onClose} />

        {/* Header */}
        <div className="od-header">
          <div className="od-header-top">
            <div>
              <h2 className="od-order-num">{order.order_number}</h2>
              <div className="od-badges">
                <span className={listBadgeClass(orderStatusLabel(order))}>{orderStatusLabel(order)}</span>
                <span className={listBadgeClass(op)}>{op}</span>
                <span className={listBadgeClass(fn)}>{fn}</span>
              </div>
            </div>
          </div>
          <div className="od-header-meta">
            <span><Calendar size={13} /> التسليم: {formatDateArabic(order.delivery_date)}</span>
            <span><Clock size={13} /> الإنشاء: {formatDateTimeEnglish(order.created_at)}</span>
            <span><User size={13} /> بواسطة: {orderCreatedBy(order)}</span>
          </div>
        </div>

        {/* Section 2: Customer Information */}
        {order.client_name && (
          <div className="cd-section">
            <h3 className="cd-section-title"><User size={16} /> بيانات العميل</h3>
            <div className="cd-info-grid">
              <div className="cd-info-row">
                <User size={14} />
                <span className="cd-client-name-link" onClick={() => { if (onCustomerClick) { onClose(); onCustomerClick(order.client_code, order.client_name); } }}>{order.client_name}</span>
              </div>
              {order.client_code && <div className="cd-info-row"><BadgeInfo size={14} /><span>C-{order.client_code}</span><button className="cd-copy-btn" onClick={() => navigator.clipboard.writeText(`C-${order.client_code}`).catch(() => {})} title="نسخ"><Copy size={12} /></button></div>}
              {order.phone && <div className="cd-info-row"><Phone size={14} /><span>{order.phone}</span><button className="cd-copy-btn" onClick={() => navigator.clipboard.writeText(order.phone).catch(() => {})} title="نسخ"><Copy size={12} /></button></div>}
              {customer?.email && <div className="cd-info-row"><Mail size={14} /><span>{customer.email}</span></div>}
              {customer?.address && <div className="cd-info-row"><MapPin size={14} /><span>{customer.address}</span></div>}
              {order.source_person && <div className="cd-info-row"><Building2 size={14} /><span>{order.source_person}</span></div>}
              {customer?.notes && <div className="cd-info-row"><FileText size={14} /><span>{customer.notes}</span></div>}
            </div>
          </div>
        )}

        {/* Section 3: Product Details */}
        <div className="cd-section">
          <h3 className="cd-section-title"><PackagePlus size={16} /> تفاصيل المنتج</h3>
          <div className="cd-info-grid">
            {(order.order_type || order.productName) && <div className="cd-info-row"><span className="cd-info-label">المنتج</span><span>{order.productName || order.order_type}</span></div>}
            {order.color && <div className="cd-info-row"><span className="cd-info-label">اللون</span><span>{order.color}</span></div>}
            {order.quantity && <div className="cd-info-row"><span className="cd-info-label">العدد</span><span>{order.quantity}</span></div>}
            {order.price > 0 && <div className="cd-info-row"><span className="cd-info-label">السعر</span><span>{formatMoney(0)}</span></div>}
            <div className="cd-info-row"><span className="cd-info-label">الإجمالي</span><span className="od-total">{formatMoney(order.total)}</span></div>
            {order.materialsStatus && <div className="cd-info-row"><span className="cd-info-label">الخامات</span><span>{materialLabel(order.materialsStatus)}</span></div>}
            {order.paymentMethod && <div className="cd-info-row"><span className="cd-info-label">طريقة الدفع</span><span>{paymentLabel(order.paymentMethod)}</span></div>}
            {order.customPaymentMethod && <div className="cd-info-row"><span className="cd-info-label">تفاصيل الدفع</span><span>{order.customPaymentMethod}</span></div>}
            {order.logo_place && <div className="cd-info-row"><span className="cd-info-label">مكان اللوجو</span><span>{order.logo_place}</span></div>}
          </div>
          {operationItems.length > 0 && (
            <div className="od-operations">
              <h4>طرق التشغيل</h4>
              {operationItems.map((item, i) => (
                <div key={i} className="od-op-item">
                  <span className="od-op-method">{item.method || `طريقة ${i + 1}`}</span>
                  {item.stitches !== undefined && <span className="stitch-count">عدد الغرز (Stitches): {item.stitches.toLocaleString("en-US")}</span>}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Section 4: Artwork & Files */}
        {hasImages && (
          <div className="cd-section">
            <h3 className="cd-section-title"><Image size={16} /> الأعمال والملفات</h3>
            <div className="od-files-grid">
              {logoImages.map((img, i) => (
                <div key={`l${i}`} className="od-file-card">
                  <div className="od-file-preview"><AttachmentImage src={img.src} alt={img.name} /></div>
                  <div className="od-file-info"><span className="od-file-name">{img.name}</span><span className="od-file-type">شكل توضيحي - {img.method}</span></div>
                  <a href={img.src} download={img.name} className="cd-action-btn" style={{ justifyContent: "center" }}><Truck size={12} /> تحميل</a>
                </div>
              ))}
              {workImages.map((img, i) => (
                <div key={`w${i}`} className="od-file-card">
                  <div className="od-file-preview"><AttachmentImage src={img.src} alt={img.name} /></div>
                  <div className="od-file-info"><span className="od-file-name">{img.name}</span><span className="od-file-type">أمر شغل - {img.method}</span></div>
                  <a href={img.src} download={img.name} className="cd-action-btn" style={{ justifyContent: "center" }}><Truck size={12} /> تحميل</a>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Section 5: Notes */}
        <div className="cd-section">
          <h3 className="cd-section-title" style={{ cursor: "pointer" }} onClick={() => setNotesExpanded(!notesExpanded)}><FileText size={16} /> الملاحظات {notesExpanded ? "▾" : "▸"}</h3>
          {notesExpanded && (
            <div className="od-notes-grid">
              {order.quality_notes && <div className="od-note"><span className="od-note-label">الجودة</span><p>{order.quality_notes}</p></div>}
              {order.production_notes && <div className="od-note"><span className="od-note-label">ملاحظات التشغيل</span><p>{order.production_notes}</p></div>}
              {order.finishing_notes && <div className="od-note"><span className="od-note-label">ملاحظات التشطيب</span><p>{order.finishing_notes}</p></div>}
              {order.notes && <div className="od-note"><span className="od-note-label">ملاحظات</span><p>{order.notes}</p></div>}
              {order.internal_notes && <div className="od-note"><span className="od-note-label">ملاحظات داخلية</span><p>{order.internal_notes}</p></div>}
              {!order.quality_notes && !order.production_notes && !order.finishing_notes && !order.notes && !order.internal_notes && <p className="cd-empty">لا توجد ملاحظات</p>}
            </div>
          )}
        </div>

        {/* Section 6: Timeline */}
        <div className="cd-section">
          <h3 className="cd-section-title"><Clock size={16} /> الجدول الزمني</h3>
          <div className="od-timeline">
            {timeline.map((ev, i) => (
              <div key={i} className={`od-timeline-item${ev.active ? " active" : ""}`}>
                <div className="od-timeline-dot" />
                <div className="od-timeline-content">
                  <span className="od-timeline-label">{ev.label}</span>
                  {ev.time && <span className="od-timeline-time">{formatDateTimeEnglish(ev.time)}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Section 7: Financial Information */}
        <div className="cd-section">
          <h3 className="cd-section-title"><CircleDollarSign size={16} /> المعلومات المالية</h3>
          <div className="cd-info-grid">
            <div className="cd-info-row"><span className="cd-info-label">سعر الوحدة</span><span>{formatMoney(order.price)}</span></div>
            <div className="cd-info-row"><span className="cd-info-label">العدد</span><span>{order.quantity}</span></div>
            <div className="cd-info-row"><span className="cd-info-label">الإجمالي</span><span className="od-total">{formatMoney(order.total)}</span></div>
            <div className="cd-info-row"><span className="cd-info-label">المدفوع</span><span className="od-paid">{formatMoney(order.paid)}</span></div>
            <div className="cd-info-row"><span className="cd-info-label">المتبقي</span><span className="od-remaining">{formatMoney(order.remaining)}</span></div>
            {order.old_balance > 0 && <div className="cd-info-row"><span className="cd-info-label">حساب قديم</span><span>{formatMoney(order.old_balance)}</span></div>}
            <div className="cd-info-row"><span className="cd-info-label">الصافي</span><span className="od-total">{formatMoney(order.net_balance)}</span></div>
          </div>
        </div>

        {/* Section 8: Activity Log */}
        {auditEntries.length > 0 && (
          <div className="cd-section">
            <h3 className="cd-section-title"><ClipboardList size={16} /> سجل النشاطات ({auditEntries.length})</h3>
            <div className="od-activity-list">
              {auditEntries.slice(0, 20).map((entry) => (
                <div key={entry.id} className="od-activity-item">
                  <div className="od-activity-dot" />
                  <div className="od-activity-content">
                    <span className="od-activity-action">{entry.action}</span>
                    <span className="od-activity-meta">{entry.user_email} &middot; {formatDateTimeEnglish(entry.created_at)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Section 9: Quick Actions */}
        <div className="cd-section cd-actions">
          <button className="cd-action-btn cd-action-primary" onClick={() => { onClose(); setView("new"); }}><Plus size={14} /> أوردر جديد</button>
          <button className="cd-action-btn" onClick={() => { printOrderDocument(order, session); addAudit(session, "ORDER_PRINTED", "orders", order.id); }}><Printer size={14} /> طباعة</button>
          <button className="cd-action-btn" onClick={() => {
            const dup = calculate({ ...order, id: crypto.randomUUID(), order_number: "", order_status: "جديد" as OrderStatus, workStage: "new" as WorkStage, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), paid: 0 });
            setOrders((current) => [dup, ...current]);
            onClose();
          }}><FilePlus size={14} /> تكرار</button>
          {order.order_status !== "تم التسليم" && <button className="cd-action-btn" onClick={() => {
            const next = calculate({ ...order, order_status: "تم التسليم" as OrderStatus, workStage: "completed" as WorkStage, updated_at: new Date().toISOString() });
            setOrders((current) => current.map((o) => o.id === order.id ? next : o));
            onClose();
          }}><Send size={14} /> تم التسليم</button>}
          {order.order_status !== "جاهز" && order.order_status !== "تم التسليم" && <button className="cd-action-btn" onClick={() => {
            const next = calculate({ ...order, order_status: "جاهز" as OrderStatus, workStage: "completed" as WorkStage, updated_at: new Date().toISOString() });
            setOrders((current) => current.map((o) => o.id === order.id ? next : o));
            onClose();
          }}><CheckCircle size={14} /> جاهز</button>}
          {order.order_status !== "مشكلة جودة" && <button className="cd-action-btn" onClick={() => {
            const next = calculate({ ...order, order_status: "مشكلة جودة" as OrderStatus, updated_at: new Date().toISOString() });
            setOrders((current) => current.map((o) => o.id === order.id ? next : o));
            onClose();
          }}><XCircle size={14} /> إلغاء / مشكلة</button>}
        </div>
      </div>
    </>
  );
}
