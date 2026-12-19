import { StitchCount } from "../components/StitchCount";
import { PopupWindowControls } from "../components/PopupWindowControls";
import { showToast } from "../utils/successToast";
import { MinimizedChip } from "../components/MinimizedChip";
import { creatorName as orderCreatedBy } from "../lib/creatorName";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import { Archive, ChevronDown, ChevronLeft, ClipboardList, Copy, Download, Eye, FilePlus, Minus, Pencil, Plus, Printer, Save, Search, Send, Trash2, Truck, X, Square } from "lucide-react";
import { DraggableDialog } from "../components/DraggableDialog";
import { PartySelect, activePartyNames } from "../components/PartyManager";
import CustomerTracking from "../components/CustomerTracking";
import { formatDateArabic, formatDateTimeCairo, formatNumber, normalizeDigitsToEnglish } from "../utils/formatters";
import { ORDER_TYPE_OPTIONS, LEGACY_ORDER_TYPES } from "../../shared/orderTypes";
import { AttachmentImage, Customer, ErrorText, Field, ImageInputWithClipboard, OperationItem, Order, OrderItem, OrderStatus, Party, Product, ReadonlyText, SearchApiResponse, WorkStage, WorkflowStage, backendJson, calculate, clipboardImageTypes, createId, emptyOrder, fileToDataUrl, formatDisplayDate, nextCustomerCode, normalizeMaterialsStatus, normalizeProduct, orderFromApi, orderQrPng, orderQrUrl, orderStatusLabel, readClipboardImageFile, safeClipboardFileName, stageLabel, valueText, workStageLabels } from "./shared";

export const onFieldOptions = ["أحمد", "رضا", "سامح"];

export const statuses: OrderStatus[] = ["جديد", "في التشغيل", "في التشطيب", "جاهز", "تم التسليم", "مشكلة جودة", "متأخر"];

export const workStageOptions = Object.keys(workStageLabels) as WorkStage[];

export const maxImageDimension = 1280;

export const maxImageBytes = 2 * 1024 * 1024;

export const maxImageBytesMessage = "حجم الصورة كبير جداً. الحد الأقصى 2 ميجابايت بعد الضغط.";

export async function compressImageFile(file: Blob, name: string): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxImageDimension / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("حدث خطأ أثناء ضغط الصورة");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const quality = file.size > maxImageBytes ? 0.75 : 0.9;
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error("حدث خطأ أثناء ضغط الصورة"))), "image/jpeg", quality);
  });
  return new File([blob], name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
}

/** Download an order's QR code as a PNG named after the order number. */
export async function downloadOrderQr(order: Order) {
  const dataUrl = await orderQrPng(order, 512).catch(() => "");
  if (!dataUrl) return;
  const safeName = String(order.order_number || order.id || "order").replace(/[\\/:*?"<>|]+/g, "_");
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = `${safeName}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function QrImage({ text, size = 72, className }: { text: string; size?: number; className?: string }) {
  const [src, setSrc] = useState<string>("");
  useEffect(() => {
    let alive = true;
    setSrc("");
    if (!text) return;
    QRCode.toDataURL(text, { width: size * 2, margin: 1, errorCorrectionLevel: "M" })
      .then((dataUrl) => { if (alive) setSrc(dataUrl); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [text, size]);
  return src ? <img className={className} src={src} alt="QR" width={size} height={size} /> : null;
}

/** Format a date value as DD/MM/YYYY (no time), preserving a usable fallback. */
export function labelDate(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "—";
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    const dd = String(parsed.getDate()).padStart(2, "0");
    const mm = String(parsed.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}/${parsed.getFullYear()}`;
  }
  return normalizeDigitsToEnglish(raw);
}

export type OrderHistory = {
  created_at: string;
  creator_name: string;
  edits: { id: string; editor_name: string; created_at: string; changes: { field: string; label: string; from: unknown; to: unknown }[] }[];
};

export function historyValueText(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (field === "delivery_date") return formatDisplayDate(value) || "—";
  if (field === "draft") return value === true || value === "true" ? "نعم" : "لا";
  if (field === "operation_attachments" && Array.isArray(value)) {
    return value.map((item: { method?: string; workOrder?: boolean; logo?: boolean }) => [item.method, item.workOrder ? "أمر شغل" : "", item.logo ? "شكل توضيحي" : ""].filter(Boolean).join(" · ")).join(" | ") || "—";
  }
  if (Array.isArray(value)) return value.map((item) => String(item)).join("، ") || "—";
  if (typeof value === "object") return JSON.stringify(value);
  return normalizeDigitsToEnglish(value);
}

/**
 * Redesigned read-only order-details view: header + prominent order number, a
 * compact info grid with the QR code beside it, then التفاصيل, طريقة التشغيل, and
 * the أمر الشغل / شكل توضيحي attachment panels, with سجل التعديلات in a collapsible
 * section. Shown in place of the form while viewing a saved order; editing still
 * uses the form via the تعديل button.
 */
export function OrderDetailsReadView({ order, canEdit, onEdit, onPrint, onViewImage }: {
  order: Order;
  canEdit: boolean;
  onEdit: () => void;
  onPrint?: () => void;
  onViewImage?: (src: string, title: string) => void;
}) {
  const qr = orderQrUrl(order);
  const [history, setHistory] = useState<OrderHistory | null>(null);
  const [histError, setHistError] = useState("");
  const [histOpen, setHistOpen] = useState(false);
  const [workPreview, setWorkPreview] = useState<{ src: string; title: string } | null>(null);
  const [previewSize, setPreviewSize] = useState<"normal" | "maximized" | "minimized">("normal");
  useEffect(() => { setWorkPreview(null); setPreviewSize("normal"); }, [order.id]);
  useEffect(() => {
    if (!workPreview) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setWorkPreview(null); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [workPreview]);
  const openWorkPreview = (src: string, title: string) => {
    setWorkPreview({ src, title });
    setPreviewSize("normal");
  };
  useEffect(() => {
    if (!order.id) return;
    let active = true;
    setHistory(null);
    setHistError("");
    backendJson<OrderHistory>(`/api/orders/${encodeURIComponent(order.id)}/history`)
      .then((data) => { if (active) setHistory(data); })
      .catch((error) => { if (active) setHistError(error instanceof Error ? error.message : "تعذر تحميل سجل التعديلات"); });
    return () => { active = false; };
  }, [order.id]);

  const items = order.operationItems || [];
  const workImages = items.filter((i) => i.workOrderImage).map((i) => ({ src: i.workOrderImage, name: i.workOrderFileName || "أمر الشغل", method: i.method }));
  const logoImages = items.filter((i) => i.logoImage).map((i) => ({ src: i.logoImage, name: i.logoFileName || "شكل توضيحي", method: i.method }));
  const methods = items.map((i) => i.method.trim()).filter(Boolean);
  const editCount = history ? history.edits.length : (order.edit_count ?? 0);
  const lastEdit = history?.edits[0];

  // Grouped exactly as requested: customer row, product row, then dates row.
  const customerRow: Array<[string, string]> = [
    ["أُضيف بواسطة", orderCreatedBy(order)],
    ["اسم العميل", valueText(order.client_name)],
    ["طرف", valueText(order.source_person)],
  ];
  const productRow: Array<[string, string]> = [
    ["نوع المنتج", valueText(order.productName || order.order_type)],
    ["اللون", valueText(order.color)],
    ["اللوجو", valueText(order.logoName || order.logo_place || order.logo_status)],
    ["العدد", order.quantity ? formatNumber(order.quantity) : "—"],
  ];
  const datesRow: Array<[string, string]> = [
    ["تاريخ عمل الأوردر", labelDate(order.created_at)],
    ["تاريخ التسليم", labelDate(order.delivery_date)],
  ];
  const renderField = ([label, value]: [string, string]) => (
    <div className="odv-field" key={label}><span className="odv-label">{label}</span><span className="odv-value">{value}</span></div>
  );

  const attachPanel = (title: string, images: Array<{ src: string; name: string; method: string }>, labelPrefix: string) => (
    <section className="odv-attach-panel">
      <h3 className="odv-section-title">{title}</h3>
      {images.length ? (
        <div className="odv-attach-grid">
          {images.map((img, i) => (
            <div className="odv-attach-card" key={i}>
              <AttachmentImage src={img.src} alt={img.name} className="odv-attach-img" onOpen={title === "أمر الشغل" ? () => openWorkPreview(img.src, img.name) : onViewImage ? () => onViewImage(img.src, `${labelPrefix}${img.method ? ` · ${img.method}` : ""}`) : undefined} />
              {img.method ? <span className="odv-attach-method">{img.method}</span> : null}
              <div className="odv-attach-actions">
                {title === "أمر الشغل" && <button type="button" className="odv-attach-dl" onClick={() => openWorkPreview(img.src, img.name)}><Eye size={13} /> عرض</button>}
                <a href={img.src} download={img.name} className="odv-attach-dl"><Download size={13} /> تحميل</a>
              </div>
            </div>
          ))}
        </div>
      ) : <p className="muted odv-empty">لا يوجد مرفق</p>}
    </section>
  );

  return (
    <div className="odv">
      <div className="odv-header">
        <div className="odv-header-copy">
          <h2 className="odv-title">تفاصيل الأوردر</h2>
          <div className="odv-number" dir="ltr">{order.order_number || "—"}</div>
        </div>
        <div className="odv-actions">
          {canEdit ? <button type="button" className="primary-btn nf-btn" onClick={onEdit}><Pencil size={16} /> تعديل الأوردر</button> : null}
          {onPrint ? <button type="button" className="primary-btn nf-btn" onClick={onPrint}><Printer size={16} /> طباعة</button> : null}
          {order.id && !order.draft ? <CustomerTracking orderId={order.id} orderNumber={order.order_number} customerName={order.client_name} /> : null}
        </div>
      </div>

      <div className="odv-infowrap">
        <div className="odv-info">
          <div className="odv-info-row odv-info-3">{customerRow.map(renderField)}</div>
          <div className="odv-info-row odv-info-4">{productRow.map(renderField)}</div>
          <div className="odv-info-row odv-info-2">{datesRow.map(renderField)}</div>
        </div>
        <div className="odv-qr">
          {qr ? <QrImage text={qr} size={150} className="odv-qr-img" /> : <p className="muted">—</p>}
          {qr ? (
            <div className="odv-qr-actions">
              <button type="button" className="primary-btn compact" onClick={() => window.open(qr, "_blank", "noopener")}><Eye size={14} /> عرض</button>
              <button type="button" className="primary-btn compact" onClick={() => void downloadOrderQr(order)}><Download size={14} /> تحميل</button>
            </div>
          ) : null}
        </div>
      </div>

      <section className="odv-section">
        <h3 className="odv-section-title">التفاصيل</h3>
        <div className="odv-details-text">{order.details ? order.details : <span className="muted">—</span>}</div>
      </section>

      <section className="odv-section">
        <h3 className="odv-section-title">طريقة التشغيل</h3>
        {methods.length ? <ol className="odv-methods">{items.filter(item => item.method.trim()).map((item, i) => <li key={i}>{item.method}{item.stitches !== undefined && <span className="stitch-count">عدد الغرز (Stitches): {item.stitches.toLocaleString("en-US")}</span>}</li>)}</ol> : <p className="muted">—</p>}
      </section>

      <div className="odv-attachments">
        {attachPanel("أمر الشغل", workImages, "أمر الشغل")}
        {attachPanel("شكل توضيحي", logoImages, "شكل توضيحي")}
      </div>
      {workPreview && createPortal(
        previewSize === "minimized" ? (
          <MinimizedChip title={`أمر الشغل · ${workPreview.title}`} onRestore={() => setPreviewSize("normal")} onClose={() => setWorkPreview(null)} />
        ) : (
          <div className="odv-preview-layer">
            <div className={`odv-preview-window${previewSize === "maximized" ? " maximized" : ""}`} role="dialog" aria-label={`معاينة ${workPreview.title}`} aria-modal="false">
              <div className="odv-preview-toolbar">
                <strong>أمر الشغل · {workPreview.title}</strong>
                <div className="odv-preview-controls dd-controls">
                  <button type="button" className="dd-ctrl" title="تصغير" aria-label="تصغير" onClick={() => setPreviewSize("minimized")}><Minus size={16} /></button>
                  {previewSize === "maximized" ? <button type="button" className="dd-ctrl" title="استعادة الحجم" aria-label="استعادة الحجم" onClick={() => setPreviewSize("normal")}><Copy size={15} /></button> : <button type="button" className="dd-ctrl" title="تكبير" aria-label="تكبير" onClick={() => setPreviewSize("maximized")}><Square size={15} /></button>}
                  <button type="button" className="dd-ctrl dd-ctrl-close" title="إغلاق" aria-label="إغلاق" onClick={() => setWorkPreview(null)}><X size={17} /></button>
                </div>
              </div>
              <div className="odv-preview-stage"><img src={workPreview.src} alt={workPreview.title} /></div>
            </div>
          </div>
        ), document.body)}

      <section className="odv-section odv-history">
        <button type="button" className="odv-history-toggle" onClick={() => setHistOpen((o) => !o)} aria-expanded={histOpen}>
          <span>سجل التعديلات ({formatNumber(editCount)})</span>
          {histOpen ? <ChevronDown size={18} /> : <ChevronLeft size={18} />}
        </button>
        {histOpen ? (
          <div className="odv-history-body">
            {lastEdit ? <p className="muted">آخر تعديل بواسطة <strong>{lastEdit.editor_name || "—"}</strong> · {formatDateTimeCairo(lastEdit.created_at)}</p> : null}
            {histError ? <p className="tab-confirm-error">{histError}</p> : null}
            {history && history.edits.length > 0 ? (
              <ol className="od-hist-list">
                {history.edits.map((edit) => (
                  <li key={edit.id}>
                    <div className="od-hist-meta"><strong>{edit.editor_name || "مستخدم غير معروف"}</strong><span>{formatDateTimeCairo(edit.created_at)}</span></div>
                    <ul>
                      {edit.changes.map((change) => (
                        <li key={change.field}><span className="od-hist-field">{change.field === "operation_attachments" ? "أمر الشغل / شكل توضيحي" : change.label}:</span> <span className="od-hist-from">{historyValueText(change.field, change.from)}</span> ← <span className="od-hist-to">{historyValueText(change.field, change.to)}</span></li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            ) : history ? <p className="muted">لا توجد تعديلات مسجلة.</p> : !histError ? <p className="muted">جارٍ التحميل…</p> : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}

export function OrderSearchModal({ open, onClose, onSelectOrder }: { open: boolean; onClose: () => void; onSelectOrder: (order: Order) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Order[]>([]);
  const [total, setTotal] = useState(0);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setResults([]);
    setTotal(0);
    setSearched(false);
    setLoading(false);
    setError("");
    setSelectedIndex(-1);
    const timer = window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 60);
    return () => window.clearTimeout(timer);
  }, [open]);

  function runSearch() {
    const q = query.trim();
    if (!q || loading) return;
    const seq = ++seqRef.current;
    setLoading(true);
    setError("");
    setSelectedIndex(-1);
    setSearched(false);
    backendJson<SearchApiResponse>(`/api/search?q=${encodeURIComponent(q)}`)
      .then((result) => {
        if (seq !== seqRef.current) return;
        const orders = (result.orders || []).map(orderFromApi);
        setResults(orders);
        setTotal(Number(result.ordersTotal ?? orders.length));
        setSearched(true);
      })
      .catch(() => { if (seq === seqRef.current) setError("تعذر إجراء البحث. حاول مرة أخرى."); })
      .finally(() => { if (seq === seqRef.current) setLoading(false); });
  }

  function onSearchKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Enter") {
      event.preventDefault();
      runSearch();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setSelectedIndex((index) => (results.length ? (index + 1) % results.length : -1));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setSelectedIndex((index) => (results.length ? (index - 1 + results.length) % results.length : -1));
    }
  }

  useEffect(() => {
    if (open && selectedIndex >= 0 && listRef.current && listRef.current.children[selectedIndex]) {
      (listRef.current.children[selectedIndex] as HTMLElement).scrollIntoView({ block: "nearest" });
    }
  }, [selectedIndex, open]);

  if (!open) return null;

  return (
    <DraggableDialog
      dialogClassName="osm-panel"
      headClassName="osm-head"
      closeClassName="osm-close"
      closeLabel="إغلاق البحث"
      ariaLabel="بحث الأوردرات"
      onClose={onClose}
      title={<div className="osm-title"><Search size={18} /><span>بحث الأوردرات</span></div>}
    >
        <div className="osm-field">
          <input ref={inputRef} value={query} autoFocus={open} onChange={(event) => { setQuery(event.target.value); setSearched(false); setResults([]); setSelectedIndex(-1); }} onKeyDown={onSearchKeyDown} placeholder="ابحث برقم الأوردر / اسم العميل / كود العميل" />
          <button type="button" className="osm-go" onClick={runSearch} disabled={loading || !query.trim()}><Search size={16} /> بحث</button>
        </div>
        {searched && <div className="osm-count">عدد النتائج: {total}</div>}
        {loading && <div className="osm-state"><span className="osm-spinner" /> جارٍ البحث...</div>}
        {!loading && error && <div className="osm-state osm-error">{error}</div>}
        {!loading && !error && searched && results.length === 0 && <div className="osm-state">لا توجد نتائج مطابقة</div>}
        {!loading && !error && results.length > 0 && (
          <div className="osm-results" ref={listRef}>
            {results.map((order, index) => (
              <button type="button" key={order.id} className={`osm-row${selectedIndex === index ? " osm-row-active" : ""}`} onMouseEnter={() => setSelectedIndex(index)} onClick={() => onSelectOrder(order)}>
                <span className="osm-row-no">{order.order_number}</span>
                <span className="osm-row-name">{order.client_name || "—"}</span>
                <span className="osm-row-date">{formatDateArabic(order.created_at)}</span>
                <span className="osm-row-status">{orderStatusLabel(order)}</span>
              </button>
            ))}
          </div>
        )}
    </DraggableDialog>
  );
}

export function OrderForm({ initial, startAsDraft = false, customers = [], products = [], parties = [], canAddProduct = false, canManageParties = false, onAddProduct, onCreateParty, onUpdateParty, onCancel, onOpenOrder, onSave, onSaveDraft, onSendToProduction, readOnly: readOnlyProp = false, canEdit = false, onViewImage, onPrint, closeSaveMode = "save", onDirtyChange, registerActions, onRetryDraftNavigation, onDraftCompleted }: { initial?: Order; startAsDraft?: boolean; customers?: Customer[]; products?: Product[]; parties?: Party[]; canAddProduct?: boolean; canManageParties?: boolean; onAddProduct?: () => void; onCreateParty?: (name: string) => Promise<void> | void; onUpdateParty?: (id: string, changes: { name?: string; active?: boolean }) => Promise<void> | void; onCancel?: () => void; onOpenOrder?: (order: Order) => void; onSave: (order: Order) => void | Promise<Order | void>; onSaveDraft?: (order: Order) => void | Promise<Order | void>; onSendToProduction?: (order: Order) => void | Promise<Order | void>; readOnly?: boolean; canEdit?: boolean; onViewImage?: (src: string, title: string) => void; onPrint?: (order: Order) => void; tabId?: string; closeSaveMode?: "draft" | "save"; onDirtyChange?: (dirty: boolean) => void; registerActions?: (actions: { saveForClose: () => Promise<boolean> } | null) => void; onRetryDraftNavigation?: () => void; onDraftCompleted?: () => void }) {
  // A brand-new order starts with no party selected ("اختر طرف"); the user must
  // pick one. Existing/draft orders keep their saved party (via initial).
  const [form, setForm] = useState<Order>(() => initial ?? { ...emptyOrder, id: createId(), source_person: "", delivery_date: "", created_at: new Date().toISOString() });
  // A saved order opens read-only; "تعديل الأوردر" unlocks it and "إلغاء" restores the saved values.
  const isSavedOrder = !!initial && !startAsDraft;
  const [editing, setEditing] = useState(false);
  const savedFormRef = useRef<Order>(form);
  const readOnly = readOnlyProp || (isSavedOrder && !editing);
  const firstActiveParty = activePartyNames(parties)[0] ?? "";
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const baselineRef = useRef<string | null>(JSON.stringify(form));
  const latestFormRef = useRef(form);
  latestFormRef.current = form;
  const draftSaveRef = useRef<Promise<boolean> | null>(null);
  // Submitted orders must never be converted back into drafts by navigation.
  const submittedOrderIdsRef = useRef(new Set<string>());
  const pendingAttachmentsRef = useRef(0);
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;
  useEffect(() => {
    const serialized = JSON.stringify(form);
    if (baselineRef.current === null) {
      baselineRef.current = serialized;
      onDirtyChangeRef.current?.(false);
      return;
    }
    onDirtyChangeRef.current?.(serialized !== baselineRef.current);
  }, [form]);
  useEffect(() => {
    if (isSavedOrder || closeSaveMode !== "draft" || JSON.stringify(form) === baselineRef.current) return;
    const timer = window.setTimeout(() => { void saveExistingDraft(); }, 700);
    return () => window.clearTimeout(timer);
  }, [form, isSavedOrder, closeSaveMode]);
  // Edit mode is granted by whoever opened the order, and only متابعة أوردرات
  // grants it. If that permission is withdrawn while the shared details tab is
  // open — e.g. the same order is reopened from a production/archive section —
  // leave edit mode but keep the current (possibly unsaved) values, so no work
  // is lost and edit mode never carries into a view-only context.
  useEffect(() => {
    if (!canEdit && editing) setEditing(false);
  }, [canEdit, editing]);
  const saveForCloseRef = useRef<() => Promise<boolean>>(async () => true);
  saveForCloseRef.current = saveForClose;
  const registerActionsRef = useRef(registerActions);
  registerActionsRef.current = registerActions;
  useEffect(() => {
    registerActionsRef.current?.({ saveForClose: () => saveForCloseRef.current() });
    return () => registerActionsRef.current?.(null);
  }, []);
  const [searchOpen, setSearchOpen] = useState(false);
  const [draftNotice, setDraftNotice] = useState("");
  useEffect(() => {
    if (!draftNotice) return;
    const timer = setTimeout(() => setDraftNotice(""), 6000);
    return () => clearTimeout(timer);
  }, [draftNotice]);
  const [productSearch, setProductSearch] = useState("");
  const [productDropdownOpen, setProductDropdownOpen] = useState(false);
  const [productHighlight, setProductHighlight] = useState(-1);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [customerHighlight, setCustomerHighlight] = useState(-1);
  const productBoxRef = useRef<HTMLDivElement>(null);
  const customerBoxRef = useRef<HTMLDivElement>(null);
  const [activeImageField, setActiveImageField] = useState<{ index: number; key: "logoImage" | "workOrderImage" } | null>(null);
  const [imageMessages, setImageMessages] = useState<Record<string, string>>({});
  const customerRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    customerRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    function closeOnOutsideClick(event: MouseEvent) {
      if (productBoxRef.current && !productBoxRef.current.contains(event.target as Node)) {
        setProductDropdownOpen(false);
      }
      if (customerBoxRef.current && !customerBoxRef.current.contains(event.target as Node)) {
        setCustomerDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, []);

  function focusNextField(current: HTMLElement) {
    const form = formRef.current;
    if (!form) return;
    const focusable = Array.from(form.querySelectorAll<HTMLElement>("input:not([readonly]):not([type='hidden']):not([type='checkbox']):not([hidden]), select:not([disabled]), textarea"));
    const index = focusable.findIndex((element) => element === current || element.contains(current));
    const next = index >= 0 ? focusable[index + 1] : undefined;
    next?.focus({ preventScroll: false });
    next?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function handleFormKeyDown(event: React.KeyboardEvent<HTMLFormElement>) {
    if (event.key !== "Enter") return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target instanceof HTMLButtonElement) return;
    if (target instanceof HTMLTextAreaElement) return;
    event.preventDefault();
    focusNextField(target);
  }

  function scrollToFirstInvalid() {
    window.requestAnimationFrame(() => {
      const first = formRef.current?.querySelector<HTMLElement>(".nf-field-invalid, .image-clipboard-field.has-error");
      if (first) {
        first.scrollIntoView({ behavior: "smooth", block: "center" });
        first.querySelector<HTMLElement>("input, select, textarea, [tabindex]")?.focus({ preventScroll: true });
      }
    });
  }
  const computed = calculate(form);
  const normalizedProducts = products.map(normalizeProduct);
  const activeProducts = normalizedProducts.filter((product) => product.status === "active");
  const selectedProduct = normalizedProducts.find((product) => product.id === form.productId);
  const visibleProducts = activeProducts.filter((product) => `${product.name} ${product.details}`.toLowerCase().includes(productSearch.trim().toLowerCase()));
  function partyIdByName(partyList: Party[], name: string): string {
    const target = (name ?? "").trim().toLowerCase();
    if (!target) return "";
    const found = partyList.find((p) => p.name.trim().toLowerCase() === target);
    return found?.id ?? "";
  }
  const currentPartyId = form.source_party_id || partyIdByName(parties, form.source_person);
  const partyKey = (name: string, id?: string) => {
    const keyId = (id || partyIdByName(parties, name)).trim().toLowerCase();
    return keyId || (name ?? "").trim().toLowerCase();
  };
  const currentPartyKeyStr = currentPartyId || (form.source_person ?? "").trim().toLowerCase();
  const partyCustomersAll = currentPartyKeyStr
    ? customers.filter((c) => {
        const ck = partyKey(c.source_person, c.source_party_id);
        return ck !== "" && ck === currentPartyKeyStr;
      })
    : [];
  const visibleCustomers = partyCustomersAll.filter((customer) => {
    const term = customerSearch.trim().toLowerCase();
    return !term || `${customer.client_name} ${customer.client_code} ${customer.phone}`.toLowerCase().includes(term);
  });
  const operationItems: OperationItem[] = form.operationItems?.length
    ? form.operationItems
    : (form.operationMethods?.length ? form.operationMethods : [""]).map((method, index) => ({
      method,
      logoImage: index === 0 ? form.logo_image_url : "",
      logoFileName: index === 0 ? form.logoFileName : "",
      workOrderImage: index === 0 ? form.work_order_image_url : "",
      workOrderFileName: index === 0 ? form.workOrderFileName : "",
    }));

  function set<K extends keyof Order>(key: K, value: Order[K]) {
    setForm((current) => calculate({ ...current, [key]: value, updated_at: new Date().toISOString() }));
  }

  function setClientName(value: string) {
    setForm((current) => {
      const existing = customers.find((customer) => customer.client_name.trim().toLowerCase() === value.trim().toLowerCase() || customer.phone === current.phone);
      const source = current.source_person || firstActiveParty;
      const clientCode = existing?.client_code || current.client_code || nextCustomerCode(customers, source);
      const updated = calculate({ ...current, customer_id: existing?.id || current.customer_id, client_name: value, client_code: clientCode, updated_at: new Date().toISOString() });
      return updated;
    });
  }

  function selectCustomer(id: string) {
    const existing = customers.find((customer) => customer.id === id);
    if (!existing) {
      setClientName(id);
      return;
    }
    setForm((current) => {
      const nextPartyId = existing.source_party_id || partyIdByName(parties, existing.source_person) || current.source_party_id;
      return calculate({
        ...current,
        customer_id: existing.id,
        client_name: existing.client_name,
        client_code: existing.client_code,
        phone: existing.phone,
        source_person: existing.source_person || current.source_person,
        source_party_id: nextPartyId,
        old_balance: existing.old_balance || current.old_balance,
        updated_at: new Date().toISOString(),
      });
    });
  }

  function handleCustomerInputFocus() {
    setCustomerSearch(form.client_name || "");
    setCustomerHighlight(-1);
    setCustomerDropdownOpen(true);
  }

  function handleCustomerInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const value = event.target.value;
    const existing = value.trim() ? customers.find((customer) => customer.client_name.trim().toLowerCase() === value.trim().toLowerCase()) : undefined;
    setCustomerSearch(value);
    setCustomerHighlight(-1);
    setCustomerDropdownOpen(true);
    setForm((current) => calculate({ ...current, client_name: value, client_code: existing?.client_code ?? "", customer_id: existing?.id ?? "", phone: existing?.phone ?? "", updated_at: new Date().toISOString() }));
  }

  function handleCustomerKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setCustomerDropdownOpen(false);
      return;
    }
    if (!customerDropdownOpen || visibleCustomers.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setCustomerHighlight((current) => (current + 1) % visibleCustomers.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setCustomerHighlight((current) => (current - 1 + visibleCustomers.length) % visibleCustomers.length);
    } else if (event.key === "Enter") {
      const customer = visibleCustomers[customerHighlight >= 0 ? customerHighlight : 0];
      if (customer) {
        event.preventDefault();
        event.stopPropagation();
        setCustomerSearch(customer.client_name);
        selectCustomer(customer.id);
        setCustomerDropdownOpen(false);
      }
    }
  }

  function selectProduct(productId: string) {
    const product = activeProducts.find((item) => item.id === productId);
    if (!product) {
      set("productId", "");
      set("productName", "");
      return;
    }
    setForm((current) => {
      const nextMethods = current.operationMethods?.some((method) => method.trim())
        ? current.operationMethods
        : (product.logoPlacement ? [product.logoPlacement] : (product.operationMethods?.length ? product.operationMethods : current.operationMethods));
      const nextOperationItems = nextMethods?.length
        ? nextMethods.map((method, index) => current.operationItems?.[index] ? { ...current.operationItems[index], method } : { method, logoImage: "", workOrderImage: "" })
        : [{ method: "", logoImage: "", workOrderImage: "" }];
      return calculate({
        ...current,
        productId: product.id,
        productName: product.name,
        quantity: current.quantity && current.quantity !== 1 ? current.quantity : product.defaultQuantity || 1,
        price: current.price,
        logo_place: current.logo_place || product.logoPlacement || "",
        operationMethods: nextMethods?.length ? nextMethods : [""],
        operationItems: nextOperationItems,
        updated_at: new Date().toISOString(),
      });
    });
  }

  function handleProductInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const value = event.target.value;
    setProductSearch(value);
    setProductHighlight(-1);
    setProductDropdownOpen(true);
    setForm((current) => calculate({ ...current, productId: "", productName: value, updated_at: new Date().toISOString() }));
  }

  function handleProductInputFocus() {
    setProductSearch(form.productName || "");
    setProductHighlight(-1);
    setProductDropdownOpen(true);
  }

  function handleProductKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setProductDropdownOpen(false);
      return;
    }
    if (!productDropdownOpen || visibleProducts.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setProductHighlight((current) => (current + 1) % visibleProducts.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setProductHighlight((current) => (current - 1 + visibleProducts.length) % visibleProducts.length);
    } else if (event.key === "Enter") {
      const product = visibleProducts[productHighlight >= 0 ? productHighlight : 0];
      if (product) {
        event.preventDefault();
        event.stopPropagation();
        setProductSearch(product.name);
        selectProduct(product.id);
        setProductDropdownOpen(false);
      }
    }
  }

  function syncOperationItems(items: OperationItem[]) {
    const normalized = items.length ? items : [{ method: "", logoImage: "", workOrderImage: "" }];
    setForm((current) => calculate({
      ...current,
      operationItems: normalized,
      operationMethods: normalized.map((item) => item.method),
      logo_image_url: normalized[0]?.logoImage || "",
      logoFileName: normalized[0]?.logoFileName || "",
      work_order_image_url: normalized[0]?.workOrderImage || "",
      workOrderFileName: normalized[0]?.workOrderFileName || "",
      updated_at: new Date().toISOString(),
    }));
  }

  function updateOperationItem(index: number, patch: Partial<OperationItem>) {
    syncOperationItems(operationItems.map((item, currentIndex) => currentIndex === index ? { ...item, ...patch } : item));
  }

  function recordStitches(src: string, count: number | null) {
    setForm(current => {
      const items = current.operationItems || [];
      if (!items.some(item => item.workOrderImage === src)) return current;
      return {...current, operationItems: items.map(item => item.workOrderImage === src
        ? {...item, stitches: count ?? undefined, stitchesRead: true} : item)};
    });
  }

  function addOperationItem() {
    if (operationItems.length >= 4) return;
    syncOperationItems([...operationItems, { method: "", logoImage: "", workOrderImage: "" }]);
  }

  function removeOperationItem(index: number) {
    if (operationItems.length === 1) return;
    syncOperationItems(operationItems.filter((_, currentIndex) => currentIndex !== index));
  }

  function operationMessageKey(index: number, key: "logoImage" | "workOrderImage") {
    return `${index}-${key}`;
  }

  function setImageMessage(index: number, key: "logoImage" | "workOrderImage", message: string) {
    setImageMessages((current) => ({ ...current, [operationMessageKey(index, key)]: message }));
  }

  async function setOperationAttachment(index: number, key: "logoImage" | "workOrderImage", file: File | undefined) {
    if (!file) return;
    pendingAttachmentsRef.current += 1;
    try {
    if (!file.size) {
      setImageMessage(index, key, "ملف الصورة فارغ");
      return;
    }
    if (!clipboardImageTypes.includes(file.type)) {
      setImageMessage(index, key, "نوع الصورة غير مدعوم. اختر صورة PNG أو JPG أو WebP");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setImageMessage(index, key, "حجم الملف أكبر من 10MB.");
      return;
    }
    try {
      let target: Blob = file;
      try {
        target = await compressImageFile(file, file.name);
      } catch {
        // Fall back to the original file if compression is unsupported.
      }
      if (target.size > maxImageBytes) {
        setImageMessage(index, key, maxImageBytesMessage);
        return;
      }
      const dataUrl = await fileToDataUrl(target as File);
      updateOperationItem(index, {
        [key]: dataUrl,
        ...(key === "workOrderImage" ? {stitches: undefined, stitchesRead: false} : {}),
        [key === "logoImage" ? "logoFileName" : "workOrderFileName"]: file.name,
        [key === "logoImage" ? "logoImageSource" : "workOrderImageSource"]: "clipboard",
        [key === "logoImage" ? "logoImageSize" : "workOrderImageSize"]: file.size,
      } as Partial<OperationItem>);
      setImageMessage(index, key, "تم لصق الصورة بحمد الله");
    } catch {
      setImageMessage(index, key, "حدث خطأ أثناء لصق الصورة");
    }
    } finally {
      pendingAttachmentsRef.current -= 1;
    }
  }

  function removeOperationAttachment(index: number, key: "logoImage" | "workOrderImage") {
    updateOperationItem(index, key === "logoImage"
      ? { logoImage: "", logoFileName: "", logoImageSource: undefined, logoImageSize: undefined }
      : { workOrderImage: "", workOrderFileName: "", workOrderImageSource: undefined, workOrderImageSize: undefined, stitches: undefined, stitchesRead: false });
    setImageMessage(index, key, "");
  }

  async function pasteFromClipboard(index: number, key: "logoImage" | "workOrderImage") {
    setActiveImageField({ index, key });
    try {
      await setOperationAttachment(index, key, await readClipboardImageFile());
    } catch (error) {
      setImageMessage(index, key, error instanceof Error ? error.message : "حدث خطأ أثناء لصق الصورة");
    }
  }

  function handleClipboardPaste(event: React.ClipboardEvent<HTMLFormElement>) {
    if (readOnly) { event.preventDefault(); return; }
    if (!(event.target instanceof Element) || !event.target.closest(".image-clipboard-field")) return;
    if (!activeImageField) {
      alert("اختر مكان الصورة أولاً");
      return;
    }
    const item = Array.from(event.clipboardData.items).find((clipboardItem) => clipboardItem.type.startsWith("image/"));
    event.preventDefault();
    if (!item) {
      setImageMessage(activeImageField.index, activeImageField.key, "لا توجد صورة في الحافظة");
      return;
    }
    if (!clipboardImageTypes.includes(item.type)) {
      setImageMessage(activeImageField.index, activeImageField.key, "نوع الصورة غير مدعوم");
      return;
    }
    const file = item.getAsFile();
    if (!file) {
      setImageMessage(activeImageField.index, activeImageField.key, "حدث خطأ أثناء لصق الصورة");
      return;
    }
    setOperationAttachment(activeImageField.index, activeImageField.key, new File([file], safeClipboardFileName(file.type), { type: file.type }));
  }

  function addItem() {
    const item: OrderItem = { id: createId(), product_name: "", details: "", product_image_url: "", logo_url: "", logo_place: "", quantity: 1, price: 0, total: 0, quality: "", status: "جديد" };
    set("items", [...form.items, item]);
  }

  function updateItem(id: string, patch: Partial<OrderItem>) {
    set("items", form.items.map((item) => item.id === id ? { ...item, ...patch } : item));
  }

  // ساده is sold ready-made: client, count and price are all it needs.
  const readyMade = form.order_type === "ساده";

  function buildValidatedOrder(forceOperation: boolean): Order | null {
    const nextErrors: Record<string, string> = {};
    const normalizedOperationItems = operationItems.map((item) => ({ ...item, method: item.method.trim() }));
    const methods = normalizedOperationItems.map((item) => item.method).filter(Boolean);
    if (!form.source_person.trim()) nextErrors.source_person = "يجب اختيار الطرف";
    if (!form.client_name.trim()) nextErrors.client_name = "اسم العميل مطلوب";
    if (!form.order_type.trim()) nextErrors.order_type = "نوع الأوردر مطلوب";
    if (Number(form.quantity || 0) < 1) nextErrors.quantity = "العدد يجب أن يكون 1 على الأقل";
    if (Number(form.price || 0) < 0) nextErrors.price = "السعر لا يمكن أن يكون بالسالب";
    if (readyMade) {
      if (!(Number(form.price || 0) > 0)) nextErrors.price = "السعر مطلوب";
    } else {
      if (!normalizeMaterialsStatus(form.materialsStatus)) nextErrors.materialsStatus = "يجب تحديد حالة الخامات";
      if (!form.delivery_date) nextErrors.delivery_date = "تاريخ التسليم مطلوب";
      if (methods.length === 0) nextErrors.operationMethods = "يجب إضافة طريقة تشغيل واحدة على الأقل";
      if (!operationItems[0]?.workOrderImage) nextErrors.workOrderImage = "أمر الشغل مطلوب";
    }
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      scrollToFirstInvalid();
      return null;
    }
    setErrors({});
    const now = new Date().toISOString();
    const selectedName = selectedProduct?.name || form.productName;
    return calculate({
      ...computed,
      productId: form.productId,
      productName: selectedName,
      order_type: form.order_type,
      materialsStatus: normalizeMaterialsStatus(form.materialsStatus),
      client_code: computed.client_code || nextCustomerCode(customers, computed.source_person || firstActiveParty),
      operationMethods: methods,
      operationItems: normalizedOperationItems.filter((item) => item.method || item.logoImage || item.workOrderImage),
      draft: false,
      workStage: forceOperation ? "operation" : (initial ? form.workStage : "new"),
      workflow_stage: forceOperation ? "التشغيل" : (initial ? stageLabel(form.workStage) as WorkflowStage : "أوردر جديد"),
      order_status: forceOperation ? "في التشغيل" : (initial ? form.order_status : "جديد"),
      operation_status: initial ? form.operation_status : "not_started",
      finishing_status: initial ? form.finishing_status : "not_started",
      created_at: computed.created_at || now,
      updated_at: now,
      ...(readyMade ? {
        delivery_date: form.delivery_date || new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" }),
        workStage: "completed" as const,
        workflow_stage: "تم التسليم" as const,
        order_status: "تم التسليم" as const,
        materialsStatus: "available" as const,
        operationMethods: [],
        operationItems: [],
      } : {}),
    });
  }

  function saveValidated(forceOperation: boolean, done: (order: Order) => void | Promise<Order | void>) {
    return async (event: React.FormEvent) => {
      event.preventDefault();
      if (saving) return;
      const order = buildValidatedOrder(forceOperation);
      if (!order) return;
      setSaving(true);
      setSaveError("");
      try {
        submittedOrderIdsRef.current.add(order.id);
        const saved = await done(order);
        if (saved && saved.order_number) {
          setForm((current) => calculate({ ...current, id: saved.id, order_number: saved.order_number, order_status: saved.order_status || current.order_status, updated_at: new Date().toISOString() }));
        }
        baselineRef.current = null;
      } catch (error) {
        submittedOrderIdsRef.current.delete(order.id);
        setSaveError(error instanceof Error ? error.message : "تعذر حفظ الأوردر. حاول مرة أخرى.");
        setSaving(false);
        return;
      }
      setSaving(false);
    };
  }

  const submit = saveValidated(false, onSave);
  async function handleSendToProduction(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (draftSaveRef.current && !await draftSaveRef.current) return;
    const order = buildValidatedOrder(!readyMade);
    if (!order) return;
    setSaving(true);
    setSaveError("");
    setDraftNotice("");
    try {
      submittedOrderIdsRef.current.add(order.id);
      await (onSendToProduction ?? onSave)(order);
      resetForNextOrder();
    } catch (error) {
      submittedOrderIdsRef.current.delete(order.id);
      setSaveError(error instanceof Error ? error.message : "تعذر حفظ الأوردر وإرساله للتشغيل. حاول مرة أخرى.");
      setSaving(false);
      return;
    }
    setSaving(false);
  }

  function resetForNextOrder() {
    const next: Order = {
      ...emptyOrder, id: createId(), source_person: "", delivery_date: "",
      created_at: new Date().toISOString(),
      operationItems: [{ method: "", logoImage: "", workOrderImage: "" }], items: [],
    };
    // Mark the fresh form clean immediately, before any queued autosave can run.
    latestFormRef.current = next;
    baselineRef.current = JSON.stringify(next);
    savedFormRef.current = next;
    onDirtyChangeRef.current?.(false);
    setForm(next);
    setErrors({});
    setSaveError("");
    setProductSearch("");
    setCustomerSearch("");
    setProductDropdownOpen(false);
    setCustomerDropdownOpen(false);
    setImageMessages({});
    setActiveImageField(null);
    window.scrollTo(0, 0);
  }

  async function saveDraftTemp(): Promise<boolean> {
    if (closeSaveMode === "draft") {
      const ok = await saveExistingDraft();
      if (ok) {
        resetForNextOrder();
        setDraftNotice("تم حفظ الأوردر مؤقتًا بحمد الله"); showToast("تم الحفظ بحمد الله");
        onDraftCompleted?.();
      }
      return ok;
    }
    if (saving) return false;
    const now = new Date().toISOString();
    const selectedName = selectedProduct?.name || form.productName;
    const order = calculate({
      ...computed,
      productId: form.productId,
      productName: selectedName,
      order_type: form.order_type,
      materialsStatus: normalizeMaterialsStatus(form.materialsStatus),
      client_code: computed.client_code || nextCustomerCode(customers, computed.source_person || firstActiveParty),
      operationMethods: operationItems.map((item) => item.method.trim()).filter(Boolean),
      operationItems,
      draft: true,
      order_status: "جديد",
      workStage: "new",
      workflow_stage: "أوردر جديد",
      operation_status: "not_started",
      finishing_status: "not_started",
      created_at: computed.created_at || now,
      updated_at: now,
    });
    setSaving(true);
    setSaveError("");
    setDraftNotice("");
    try {
      // Draft (with its attachments) is fully saved to the backend before we clear.
      const saved = await onSaveDraft?.(order);
      if (!initial) {
        // Brand-new order page: clear the form for a completely new order and stay
        // here. The saved draft keeps its own copy (incl. uploaded attachments); a
        // fresh id + empty order_number means the next save is a new order, never an
        // overwrite, and the order number is generated on save as usual.
        setForm({
          ...emptyOrder,
          id: createId(),
          source_person: "",
          delivery_date: "",
          created_at: new Date().toISOString(),
          operationItems: [{ method: "", logoImage: "", workOrderImage: "" }],
          items: [],
        });
        baselineRef.current = null;
        setErrors({});
        // Drop the previous order's attachment previews from the DOM-backed inputs.
        const previews = document.querySelectorAll(".image-clipboard-field .upload-preview, .image-clipboard-field img");
        previews.forEach((el) => el.remove());
      } else if (saved && saved.order_number) {
        // Editing an existing draft: keep editing it, with its original number.
        setForm((current) => calculate({ ...current, id: saved.id, order_number: saved.order_number, updated_at: new Date().toISOString() }));
        baselineRef.current = null;
      }
      setDraftNotice("تم حفظ الأوردر مؤقتًا بحمد الله"); showToast("تم الحفظ بحمد الله");
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "تعذر حفظ المسودة. حاول مرة أخرى.");
      setSaving(false);
      return false;
    }
    setSaving(false);
    return true;
  }

  async function saveExistingDraft(): Promise<boolean> {
    if (isSavedOrder || !onSaveDraft) return true;
    if (draftSaveRef.current) {
      const finished = await draftSaveRef.current;
      if (!finished) return false;
    }
    const task = (async () => {
      while (pendingAttachmentsRef.current > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, 25));
      }
      // Let React commit an attachment that finished processing in this tick.
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const snapshot = latestFormRef.current;
      if (submittedOrderIdsRef.current.has(snapshot.id)) return true;
      const serialized = JSON.stringify(snapshot);
      if (serialized === baselineRef.current) return true;
      const now = new Date().toISOString();
      const order = calculate({
        ...snapshot,
        operationMethods: (snapshot.operationItems || []).map((item) => item.method.trim()).filter(Boolean),
        draft: true,
        order_status: "جديد",
        workStage: "new",
        workflow_stage: "أوردر جديد",
        operation_status: "not_started",
        finishing_status: "not_started",
        created_at: snapshot.created_at || now,
        updated_at: now,
      });
      setSaving(true);
      setSaveError("");
      try {
        const saved = await onSaveDraft(order);
        if (saved) {
          setForm((current) => {
            const next = { ...current, id: saved.id, order_number: saved.order_number || current.order_number };
            if (JSON.stringify(current) === serialized) {
              next.operationItems = saved.operationItems;
              baselineRef.current = JSON.stringify(next);
              onDirtyChangeRef.current?.(false);
            } else {
              next.operationItems = current.operationItems?.map((item, index) => {
                const old = snapshot.operationItems?.[index];
                const uploaded = saved.operationItems?.[index];
                return {
                  ...item,
                  logoImage: old && item.logoImage === old.logoImage ? uploaded?.logoImage || item.logoImage : item.logoImage,
                  workOrderImage: old && item.workOrderImage === old.workOrderImage ? uploaded?.workOrderImage || item.workOrderImage : item.workOrderImage,
                };
              });
              baselineRef.current = serialized;
            }
            latestFormRef.current = next;
            return next;
          });
        }
        return true;
      } catch (error) {
        console.error("Draft autosave failed", error);
        // Say what the server refused. Only a request that never got an answer is a connection problem.
        const status = (error as { status?: number }).status;
        const reason = error instanceof Error ? error.message : "";
        setSaveError(status && status >= 400 && status < 500 && /[\u0600-\u06FF]/.test(reason)
          ? `تعذر حفظ المسودة تلقائيًا: ${reason}`
          : "تعذر حفظ المسودة تلقائيًا. تحقق من الاتصال ثم أعد المحاولة.");
        return false;
      } finally {
        setSaving(false);
      }
    })();
    draftSaveRef.current = task;
    try { return await task; }
    finally { if (draftSaveRef.current === task) draftSaveRef.current = null; }
  }

  async function saveForClose(): Promise<boolean> {
    if (closeSaveMode === "draft") return saveExistingDraft();
    if (saving) return false;
    const order = buildValidatedOrder(false);
    if (!order) return false;
    setSaving(true);
    setSaveError("");
    try {
      const saved = await onSave(order);
      if (saved && saved.order_number) {
        setForm((current) => calculate({ ...current, id: saved.id, order_number: saved.order_number, order_status: saved.order_status || current.order_status, updated_at: new Date().toISOString() }));
      }
      baselineRef.current = JSON.stringify(form);
      onDirtyChangeRef.current?.(false);
      if (isSavedOrder) {
        savedFormRef.current = saved && typeof saved === "object" ? saved : order;
        setEditing(false);
      }
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "تعذر حفظ الأوردر. حاول مرة أخرى.");
      setSaving(false);
      return false;
    }
    setSaving(false);
    return true;
  }

  function startEditing() {
    savedFormRef.current = form;
    setErrors({});
    setSaveError("");
    setEditing(true);
  }

  function cancelEditing() {
    setForm(savedFormRef.current);
    baselineRef.current = null;
    setErrors({});
    setSaveError("");
    setEditing(false);
  }

  async function saveEdits() {
    if (saving) return;
    // Nothing changed: leave edit mode without a request, so no edit is recorded.
    if (JSON.stringify(form) === JSON.stringify(savedFormRef.current)) {
      setEditing(false);
      return;
    }
    const order = buildValidatedOrder(false);
    if (!order) return;
    setSaving(true);
    setSaveError("");
    try {
      const saved = await onSave(order);
      const committed = saved && typeof saved === "object" ? saved : order;
      savedFormRef.current = committed;
      setForm(committed);
      baselineRef.current = null;
      setEditing(false);
    } catch (error) {
      // Keep everything the user entered (including pasted images) so they can retry.
      setSaveError(error instanceof Error ? error.message : "تعذر حفظ التعديلات. حاول مرة أخرى.");
    } finally {
      setSaving(false);
    }
  }
  const canSubmit = Boolean(
    form.client_name.trim() &&
    Number(form.quantity || 0) >= 1 &&
    (readyMade
      ? Number(form.price || 0) > 0
      : form.delivery_date && normalizeMaterialsStatus(form.materialsStatus) && operationItems[0]?.workOrderImage),
  );

  function renderOperationCard(item: OperationItem, index: number) {
    return (
      <div className="operation-card" key={index}>
        <div className="operation-item-row">
          <label className={`nf-field${errors.operationMethods && index === 0 ? " nf-field-invalid" : ""}`}>
            <span>طريقة التشغيل {operationItems.length > 1 ? index + 1 : ""}</span>
            <input value={item.method} onChange={(event) => updateOperationItem(index, { method: event.target.value })} placeholder={index === 0 ? "" : "مثال: ظهر"} disabled={readOnly} />
          </label>
          {!readOnly && operationItems.length < 4 && <button type="button" className="primary-btn compact operation-add-btn" title="إضافة طريقة تشغيل" onClick={addOperationItem}><Plus size={16} /></button>}
          {!readOnly && operationItems.length > 1 && <button type="button" className="ghost-btn compact operation-delete-btn" onClick={() => removeOperationItem(index)}>حذف</button>}
        </div>
        <StitchCount src={item.workOrderImage} count={item.stitches} attempted={item.stitchesRead} onDetected={recordStitches} />
        <div className="operation-card-images">
          <ImageInputWithClipboard
            large
            pasteOnly
            required={index === 0 && !readOnly}
            label="أمر الشغل"
            error={index === 0 ? errors.workOrderImage : ""}
            value={item.workOrderImage}
            fileName={item.workOrderFileName}
            fileSize={item.workOrderImageSize}
            source={item.workOrderImageSource}
            active={!readOnly && activeImageField?.index === index && activeImageField.key === "workOrderImage"}
            status={imageMessages[operationMessageKey(index, "workOrderImage")]}
            onActivate={() => setActiveImageField({ index, key: "workOrderImage" })}
            onPaste={() => pasteFromClipboard(index, "workOrderImage")}
            onRemove={() => removeOperationAttachment(index, "workOrderImage")}
            onDropFile={(file) => setOperationAttachment(index, "workOrderImage", file)}
            onView={onViewImage ? () => onViewImage(item.workOrderImage, `أمر الشغل${form.order_number ? ` · ${form.order_number}` : ""}`) : undefined}
            disabled={readOnly}
          />
          <ImageInputWithClipboard
            large
            pasteOnly
            label="شكل توضيحي"
            error={index === 0 ? errors.logoImage : ""}
            value={item.logoImage}
            fileName={item.logoFileName}
            fileSize={item.logoImageSize}
            source={item.logoImageSource}
            active={!readOnly && activeImageField?.index === index && activeImageField.key === "logoImage"}
            status={imageMessages[operationMessageKey(index, "logoImage")]}
            onActivate={() => setActiveImageField({ index, key: "logoImage" })}
            onPaste={() => pasteFromClipboard(index, "logoImage")}
            onRemove={() => removeOperationAttachment(index, "logoImage")}
            onDropFile={(file) => setOperationAttachment(index, "logoImage", file)}
            onView={onViewImage ? () => onViewImage(item.logoImage, `شكل توضيحي${form.order_number ? ` · ${form.order_number}` : ""}`) : undefined}
            disabled={readOnly}
          />
        </div>
      </div>
    );
  }

  const isEdit = !!initial && !startAsDraft;

  // Viewing a saved order shows the redesigned read-only details layout; the form
  // is used only when actively editing (via تعديل) or creating/resuming a draft.
  if (isEdit && !editing) {
    return (
      <OrderDetailsReadView
        order={computed}
        canEdit={canEdit && !readOnlyProp}
        onEdit={startEditing}
        onPrint={onPrint ? () => onPrint(computed) : undefined}
        onViewImage={onViewImage}
      />
    );
  }

  return (
    <>
    <form ref={formRef} className={`order-form order-form-modern${readOnly ? " nf-readonly" : ""}`} onSubmit={submit} onPaste={handleClipboardPaste} onKeyDown={handleFormKeyDown}>
      {!readOnly && onOpenOrder && (
        <div className="order-form-toolbar">
          <button type="button" className="order-form-search-btn" onClick={() => setSearchOpen(true)}><Search size={20} /><span className="order-form-search-label">بحث</span></button>
        </div>
      )}
      {/* Buttons first, so they are at hand without scrolling the whole form. */}
      <div className="nf-save-error">
        {closeSaveMode === "draft" && saveError ? (
          <div className="draft-autosave-error" role="alert">
            <span>{saveError}</span>
            <button type="button" className="ghost-btn compact" onClick={() => { if (onRetryDraftNavigation) onRetryDraftNavigation(); else void saveExistingDraft(); }}>إعادة المحاولة</button>
          </div>
        ) : <ErrorText message={saveError} />}
      </div>

      <div className="nf-draft-notice">
        {draftNotice && <small className="field-success">{draftNotice}</small>}
      </div>


      {isEdit && (
        <div className="nf-actionbar nf-actionbar-edit">
          {editing ? (
            <>
              <button type="button" className="primary-btn nf-btn nf-btn-save-edits" onClick={() => void saveEdits()} disabled={saving}><Save size={16} /> {saving ? "جارٍ الحفظ..." : "حفظ التعديلات"}</button>
              <button type="button" className="ghost-btn nf-btn nf-btn-cancel" onClick={cancelEditing} disabled={saving}><X size={16} /> إلغاء</button>
            </>
          ) : (
            <>
              {canEdit && !readOnlyProp && <button type="button" className="primary-btn nf-btn nf-btn-edit" onClick={startEditing}><Pencil size={16} /> تعديل الأوردر</button>}
              {onPrint && <button type="button" className="primary-btn nf-btn nf-btn-print" onClick={() => onPrint(computed)}><Printer size={16} /> طباعة</button>}
            </>
          )}
        </div>
      )}

      {!isEdit && (
      <div className="nf-actionbar">
        {readOnly ? (
          <>
            <button type="button" className="ghost-btn nf-btn nf-btn-cancel" onClick={onCancel}><X size={16} /> رجوع</button>
            {onPrint && <button type="button" className="primary-btn nf-btn nf-btn-print" onClick={() => onPrint(computed)}><Printer size={16} /> طباعة</button>}
          </>
        ) : onSaveDraft || onSendToProduction ? (
          <>
            {onSaveDraft && <button type="button" className="primary-btn nf-btn nf-btn-draft" onClick={saveDraftTemp} disabled={saving}><FilePlus size={16} /> حفظ مؤقت</button>}
            <button type="button" className="primary-btn nf-btn nf-btn-to-op" onClick={handleSendToProduction} disabled={saving}>{readyMade ? <><Archive size={16} /> اتمام الاوردر</> : <><Truck size={16} /> اذهب للتشغيل</>}</button>
            {onPrint && <button type="button" className="primary-btn nf-btn nf-btn-print" onClick={() => onPrint(computed)}><Printer size={16} /> طباعة</button>}
          </>
        ) : (
          <>
            <button type="submit" className="primary-btn nf-btn nf-btn-create" disabled={saving || !canSubmit}>{saving ? "جارٍ الحفظ..." : "إرسال أوردر"} <Send size={16} /></button>
            {onCancel && <button type="button" className="ghost-btn nf-btn nf-btn-cancel" onClick={onCancel}><X size={16} /> إلغاء</button>}
          </>
        )}
      </div>
      )}

      <div className="nf-grid">
        <div className="nf-col nf-col-right">
          <section className="nf-card nf-card-order">
            <header className="nf-card-head">
              <span className="nf-card-icon"><ClipboardList size={19} /></span>
              <div>
                <h3>{isEdit ? `تفاصيل الطلب #${form.order_number}` : startAsDraft && initial ? `استكمال الأوردر #${form.order_number}` : "أوردر جديد"}</h3>
              </div>
              <div className="nf-head-fields">
              <label className={`nf-field${errors.order_type ? " nf-field-invalid" : ""}`}>
                <span>نوع الاوردر <em className="nf-required">*</em></span>
                <select aria-required="true" aria-invalid={Boolean(errors.order_type)} value={form.order_type} onChange={(event) => set("order_type", event.target.value)} disabled={readOnly}>
                  <option value="">اختر نوع الأوردر</option>
                  {/* An old order keeps its legacy type (تطريز / طباعه) so the field is not blanked when it is opened. */}
                  {(LEGACY_ORDER_TYPES as readonly string[]).includes(form.order_type) && <option value={form.order_type}>{form.order_type}</option>}
                  {ORDER_TYPE_OPTIONS.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
                <ErrorText message={errors.order_type} />
              </label>
              {!readyMade && <RedDatePicker required className={`nf-field nf-field-delivery${errors.delivery_date ? " nf-field-invalid" : ""}`} label="تاريخ التسليم" value={form.delivery_date} onChange={(value) => set("delivery_date", value)} error={errors.delivery_date} disabled={readOnly} />}
              </div>
            </header>
            <div className="nf-row nf-row-order">
              <label className="nf-field">
                <span>تاريخ عمل الأوردر</span>
                <input value={formatDateTimeCairo(form.created_at)} readOnly />
              </label>
              <label className="nf-field">
                <span>رقم الأوردر</span>
                <input value={form.order_number} readOnly placeholder="يُولَّد عند الحفظ" title={form.order_number} />
              </label>
               <label className={`nf-field${errors.source_person ? " nf-field-invalid" : ""}`}>
                 <span>طرف<em className="nf-required">*</em></span>
                 <PartySelect
                   placeholder="اختر طرف"
                   value={form.source_person}
                   onChange={(name) => {
                     setForm((current) => {
                       const nextId = partyIdByName(parties, name);
                       const stillBelongs = current.customer_id
                         ? (() => {
                             const c = customers.find((x) => x.id === current.customer_id);
                             if (!c) return false;
                             const ck = (c.source_party_id || partyIdByName(parties, c.source_person) || c.source_person).trim().toLowerCase();
                             const nk = (nextId || name).trim().toLowerCase();
                             return ck !== "" && ck === nk;
                           })()
                         : false;
                       if (current.customer_id && !stillBelongs) {
                         return calculate({
                           ...current,
                           source_person: name,
                           source_party_id: nextId,
                           customer_id: "",
                           client_name: "",
                           client_code: "",
                           phone: "",
                           updated_at: new Date().toISOString(),
                         });
                       }
                       return calculate({ ...current, source_person: name, source_party_id: nextId, updated_at: new Date().toISOString() });
                     });
                   }}
                   parties={parties}
                   canManage={canManageParties && !readOnly}
                   onCreate={onCreateParty}
                   onUpdate={onUpdateParty}
                   disabled={readOnly}
                 />
                 <ErrorText message={errors.source_person} />
               </label>
               <label className={`nf-field${errors.client_name ? " nf-field-invalid" : ""}`}>
                 <span>اسم العميل<em className="nf-required">*</em></span>
                 <select
                   value={form.customer_id || ""}
                   onChange={(event) => {
                     const value = event.target.value;
                     setCustomerSearch("");
                     setCustomerHighlight(-1);
                     if (value) selectCustomer(value);
                     else {
                       setForm((current) => calculate({ ...current, customer_id: "", client_name: "", client_code: "", phone: "", updated_at: new Date().toISOString() }));
                     }
                   }}
                   onFocus={handleCustomerInputFocus}
                   disabled={readOnly || !form.source_person}
                 >
                   <option value="" disabled hidden>
                     {!form.source_person ? "اختر الطرف أولًا" : partyCustomersAll.length === 0 ? "لا يوجد عملاء لهذا الطرف" : "اختر العميل"}
                   </option>
                   {partyCustomersAll.map((customer) => (
                     <option key={customer.id} value={customer.id}>
                       {customer.client_name}{customer.client_code ? ` (${customer.client_code})` : ""}
                     </option>
                   ))}
                 </select>
                 <ErrorText message={errors.client_name} />
               </label>
              <label className="nf-field">
                <span>كود العميل</span>
                <input value={form.client_code || nextCustomerCode(customers, form.source_person || "")} readOnly />
              </label>
            </div>

            <div className="nf-row nf-row-products nf-row-four">
              <label className={`nf-field${errors.productId ? " nf-field-invalid" : ""}`}>
                <span>نوع المنتج</span>
                <div className="nf-product-combobox" ref={productBoxRef}>
                  <input
                    value={form.productName}
                    onChange={handleProductInputChange}
                    onFocus={handleProductInputFocus}
                    onKeyDown={handleProductKeyDown}
                    placeholder={activeProducts.length ? "اكتب أو اختر نوع المنتج" : "اكتب نوع المنتج"}
                    disabled={readOnly}
                  />
                  {productDropdownOpen && visibleProducts.length > 0 && (
                    <div className="nf-product-dropdown">
                      {visibleProducts.map((product, index) => (
                        <button
                          type="button"
                          key={product.id}
                          className={`nf-product-option${index === productHighlight ? " selected" : ""}`}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => { setProductSearch(product.name); selectProduct(product.id); setProductDropdownOpen(false); }}
                        >
                          {product.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <ErrorText message={errors.productId} />
              </label>
              <label className="nf-field">
                <span>اللون</span>
                <input value={form.color ?? ""} onChange={(event) => set("color", event.target.value)} placeholder="اختياري" disabled={readOnly} />
              </label>
              <label className="nf-field">
                <span>اسم اللوجو</span>
                <input value={form.logoName ?? ""} maxLength={200} onChange={(event) => set("logoName", event.target.value)} placeholder="اختياري" disabled={readOnly} />
              </label>
              {!isEdit && !readyMade && (
                <div className={`nf-field nf-field-materials-inrow${errors.materialsStatus ? " nf-field-invalid" : ""}`}>
                  <div className="nf-materials-line">
                    <span className="nf-materials-label">الخامات<em className="nf-required">*</em></span>
                    <div className="nf-radio-group">
                      <label className="nf-radio">
                        <input type="radio" name="materialsStatus" value="available" checked={normalizeMaterialsStatus(form.materialsStatus) === "available"} onChange={() => set("materialsStatus", "available")} disabled={readOnly} />
                        <span className="nf-radio-mark" aria-hidden="true" />
                        <span>موجود</span>
                      </label>
                      <label className="nf-radio">
                        <input type="radio" name="materialsStatus" value="unavailable" checked={normalizeMaterialsStatus(form.materialsStatus) === "unavailable"} onChange={() => set("materialsStatus", "unavailable")} disabled={readOnly} />
                        <span className="nf-radio-mark" aria-hidden="true" />
                        <span>غير موجود</span>
                      </label>
                    </div>
                  </div>
                  <ErrorText message={errors.materialsStatus} />
                </div>
              )}
            </div>

            <div className="nf-row nf-row-products nf-row-four">
              <label className={`nf-field${errors.quantity ? " nf-field-invalid" : ""}`}>
                <span>العدد<em className="nf-required">*</em></span>
                <input type="number" min={1} value={form.quantity || ""} onChange={(event) => set("quantity", Number(event.target.value))} disabled={readOnly} />
                <ErrorText message={errors.quantity} />
              </label>
              {!isEdit && (
                <>
                  <label className={`nf-field${errors.price ? " nf-field-invalid" : ""}`}>
                    <span>السعر</span>
                    <input type="number" min={0} step="0.01" value={form.price || ""} onChange={(event) => set("price", Number(event.target.value))} disabled={readOnly} />
                    <ErrorText message={errors.price} />
                  </label>
                  <ReadonlyText className="nf-field" label="الإجمالي" value={(form.quantity || form.price) ? formatNumber(computed.total) : ""} />
                </>
              )}
            </div>

          </section>

          <section className="nf-card nf-card-details">
            <label className="nf-field">
              <span>التفاصيل</span>
              <textarea
                value={form.details || ""}
                onChange={(event) => set("details", event.target.value)}
                placeholder="اكتب تفاصيل الأوردر هنا..."
                rows={4}
                dir="rtl"
                disabled={readOnly}
              />
            </label>
          </section>

          {!readyMade && operationItems[0] && renderOperationCard(operationItems[0], 0)}
        </div>
        <div className="nf-col nf-col-left">
          {!readyMade && operationItems.slice(1).map((item, index) => renderOperationCard(item, index + 1))}
        </div>
      </div>

      <div className="nf-operation-error">
        <ErrorText message={errors.operationMethods} />
      </div>

      <div className="form-grid" hidden>
        <Field label="رقم الأوردر" value={form.order_number} onChange={(value) => set("order_number", value)} disabled={readOnly} />
        <PartyField value={form.source_person} onChange={(value) => set("source_person", value)} disabled={readOnly} />
        <label>اسم العميل<select value={form.customer_id || ""} onChange={(event) => event.target.value && selectCustomer(event.target.value)} disabled={readOnly}><option value="" disabled hidden>اختر العميل</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.client_name}{customer.client_code ? ` (${customer.client_code})` : ""}</option>)}</select></label>
        <ReadonlyText label="كود العميل" value={form.client_code || nextCustomerCode(customers, form.source_person || firstActiveParty)} />
        <Field label="رقم التليفون" value={form.phone} onChange={(value) => set("phone", value)} disabled={readOnly} />
        <Field label="تاريخ التسليم" type="date" value={form.delivery_date} onChange={(value) => set("delivery_date", value)} disabled={readOnly} />
        <Field label="السعر" type="number" value={form.price} onChange={(value) => set("price", Number(value))} disabled={readOnly} />
        <Field label="العدد" type="number" value={form.quantity} onChange={(value) => set("quantity", Number(value))} disabled={readOnly} />
        <Readonly label="الإجمالي" value={computed.total} />
        <Field label="المدفوع" type="number" value={form.paid} onChange={(value) => set("paid", Number(value))} disabled={readOnly} />
        <Readonly label="باقي الحساب" value={computed.remaining} />
        <Field label="حساب قديم" type="number" value={form.old_balance} onChange={(value) => set("old_balance", Number(value))} disabled={readOnly} />
        <Readonly label="صافي حساب العميل" value={computed.net_balance} />
        <Field label="النوع" value={form.order_type} onChange={(value) => set("order_type", value)} disabled={readOnly} />
        <Select label="لوجو موجود/غير موجود" value={form.logo_status} options={["موجود", "غير موجود"]} onChange={(value) => set("logo_status", value)} disabled={readOnly} />
        <StageSelect label="مرحلة الشغل" value={form.workStage} onChange={(value) => set("workStage", value)} disabled={readOnly} />
        <Select label="الحالة" value={form.order_status} options={statuses} onChange={(value) => set("order_status", value as OrderStatus)} disabled={readOnly} />
        <Field label="التشغيل" value={form.operation_status} onChange={(value) => set("operation_status", value)} disabled={readOnly} />
        <Field label="التشطيب" value={form.finishing_status} onChange={(value) => set("finishing_status", value)} disabled={readOnly} />
        <Field label="قطعة مقطوعة" type="number" value={form.damaged_pieces} onChange={(value) => set("damaged_pieces", Number(value))} disabled={readOnly} />
      </div>
      <section className="line-items" hidden>
        <div className="panel-head">
          <h3>المنتجات</h3>
          <button type="button" className="ghost-btn compact" onClick={addItem}>+ إضافة منتج</button>
        </div>
        {form.items.length === 0 && <p className="muted">اضغط إضافة منتج لإضافة أكثر من منتج داخل نفس الأوردر.</p>}
        {form.items.map((item, index) => (
          <div className="line-item" key={item.id}>
            <h4>منتج {index + 1}</h4>
            <Field label="المنتج" value={item.product_name} onChange={(value) => updateItem(item.id, { product_name: value })} disabled={readOnly} />
            <Field label="التفاصيل" value={item.details} onChange={(value) => updateItem(item.id, { details: value })} disabled={readOnly} />
            <Field label="مكان اللوجو" value={item.logo_place} onChange={(value) => updateItem(item.id, { logo_place: value })} disabled={readOnly} />
            <Field label="العدد" type="number" value={item.quantity} onChange={(value) => updateItem(item.id, { quantity: Number(value) })} disabled={readOnly} />
            <Field label="السعر" type="number" value={item.price} onChange={(value) => updateItem(item.id, { price: Number(value) })} disabled={readOnly} />
            <Readonly label="الإجمالي" value={item.total} />
            <Field label="الجودة" value={item.quality} onChange={(value) => updateItem(item.id, { quality: value })} disabled={readOnly} />
            <Field label="الحالة" value={item.status} onChange={(value) => updateItem(item.id, { status: value })} disabled={readOnly} />
            <button type="button" className="danger-text line-remove" onClick={() => set("items", form.items.filter((current) => current.id !== item.id))}>حذف المنتج</button>
          </div>
        ))}
      </section>
    </form>
    <OrderSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} onSelectOrder={onOpenOrder || (() => setSearchOpen(false))} />
    </>
  );
}

export function DraftsPage({ orders, onResume, onDelete }: { orders: Order[]; onResume: (order: Order) => void; onDelete?: (order: Order) => Promise<void> }) {
  const drafts = useMemo(
    () =>
      orders
        .filter((order) => order.draft)
        .slice()
        .sort((a, b) => (b.updated_at || b.created_at || "").localeCompare(a.updated_at || a.created_at || "")),
    [orders],
  );
  const [confirmOrder, setConfirmOrder] = useState<Order | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const deleting = deletingId !== null;

  async function confirmDelete() {
    if (!confirmOrder || deleting) return;
    const target = confirmOrder;
    setDeletingId(target.id);
    setError("");
    setNotice("");
    try {
      await onDelete?.(target);
      setNotice("تم حذف المسودة بحمد الله");
      setConfirmOrder(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر حذف المسودة. حاول مرة أخرى.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="panel drafts-panel">
      <div className="panel-head">
        <h2>حفظ مؤقت</h2>
        <span className="muted">{drafts.length ? `${drafts.length} أوردر محفوظ مؤقتًا` : "لا توجد أوردرات محفوظة مؤقتًا"}</span>
      </div>
      <div className="drafts-notice">{notice && <small className="field-success">{notice}</small>}</div>
      <div className="table-wrap">
        <table className="drafts-table">
          <thead>
            <tr>
              <th>رقم الأوردر</th>
              <th>اسم العميل</th>
              <th>نوع الأوردر</th>
              <th className="order-creator-cell">أُضيف بواسطة</th>
              <th>آخر حفظ</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {drafts.length === 0 && (
              <tr>
                <td colSpan={6} className="muted">لا توجد أوردرات محفوظة مؤقتًا. اضغط "حفظ مؤقت" داخل أوردر جديد لإضافتها هنا.</td>
              </tr>
            )}
            {drafts.map((order) => (
              <tr key={order.id}>
                <td className="data-value">{order.order_number || "-"}</td>
                <td>{order.client_name || "-"}</td>
                <td>{order.order_type || "-"}</td>
                <td className="order-creator-cell" title={orderCreatedBy(order)}>{orderCreatedBy(order)}</td>
                <td>{order.updated_at || order.created_at ? formatDateTimeCairo(order.updated_at || order.created_at) : "-"}</td>
                <td>
                  <div className="drafts-row-actions">
                    <button type="button" className="primary-btn nf-btn nf-btn-draft" onClick={() => onResume(order)}>استكمال الأوردر</button>
                    {onDelete && (
                      <button type="button" className="primary-btn nf-btn drafts-delete-btn" disabled={deletingId === order.id} onClick={() => { setError(""); setNotice(""); setConfirmOrder(order); }}>
                        <Trash2 size={16} /> حذف
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {confirmOrder && (
        <div className="drafts-confirm-overlay" role="dialog" aria-modal="true" aria-label="تأكيد حذف المسودة"><PopupWindowControls onClose={() => { setConfirmOrder(null); setError(""); }} />
          <div className="drafts-confirm">
            <h3>تأكيد حذف المسودة</h3>
            <p>هل تريد حذف الأوردر <span className="data-value">{confirmOrder.order_number || "-"}</span> المحفوظ مؤقتًا؟ لا يمكن التراجع عن هذا الإجراء.</p>
            {error && <small className="field-error drafts-confirm-error">{error}</small>}
            <div className="drafts-confirm-actions">
              <button type="button" className="primary-btn nf-btn" disabled={deleting} onClick={() => void confirmDelete()}>{deleting ? "جارٍ الحذف…" : "حذف"}</button>
              <button type="button" className="ghost-btn nf-btn" disabled={deleting} onClick={() => { setConfirmOrder(null); setError(""); }}>إلغاء</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export function PartyField({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled?: boolean }) {
  return (
    <label>
      على
      <select value={onFieldOptions.includes(value) ? value : ""} onChange={(event) => onChange(event.target.value)} disabled={disabled}>
        <option value="" disabled hidden>اختر</option>
        {onFieldOptions.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );
}

export function Readonly({ label, value, className }: { label: string; value: number; className?: string }) {
  return <label className={className}>{label}<input value={formatNumber(value)} readOnly /></label>;
}

export function Select({ label, value, options, onChange, className, disabled }: { label: string; value: string; options: string[]; onChange: (value: string) => void; className?: string; disabled?: boolean }) {
  return <label className={className}>{label}<select value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled}>{options.map((option) => <option key={option}>{option}</option>)}</select></label>;
}

export function compactDateValue(value: string) {
  if (!value) return "";
  const parts = normalizeDigitsToEnglish(value).split("-");
  const [year, month, day] = parts;
  const monthNum = Number(month);
  const dayNum = Number(day);
  if (!year || !month || !day || Number.isNaN(monthNum) || Number.isNaN(dayNum)) return normalizeDigitsToEnglish(value).replace(/NaN/g, "");
  return `${year}-${monthNum}-${dayNum}`;
}

export function StageSelect({ label, value, onChange, disabled }: { label: string; value: WorkStage; onChange: (value: WorkStage) => void; disabled?: boolean }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value as WorkStage)} disabled={disabled}>
        {workStageOptions.map((stage) => <option key={stage} value={stage}>{stageLabel(stage)}</option>)}
      </select>
    </label>
  );
}

export function RedDatePicker({ label, value, onChange, error, className, required, disabled }: { label: string; value: string; onChange: (value: string) => void; error?: string; className?: string; required?: boolean; disabled?: boolean }) {
  const displayValue = compactDateValue(value);
  return (
    <label className={`red-date-picker${className ? ` ${className}` : ""}`}>
      <span>{label}{required && <em className="nf-required">*</em>}</span>
      <span className="delivery-date-field">
        <input className="delivery-date-input" type="date" value={value} onChange={(event) => onChange(normalizeDigitsToEnglish(event.target.value))} aria-label={label} disabled={disabled} />
        <span className={`delivery-date-display${displayValue ? " has-value" : ""}`} aria-hidden="true">{displayValue || "mm/dd/yyyy"}</span>
      </span>
      <ErrorText message={error} />
    </label>
  );
}
