import { PopupWindowControls } from "../components/PopupWindowControls";
import { useEffect, useMemo, useState } from "react";
import { ClipboardList, PackagePlus, Pencil, Plus, Save, Search, Trash2, X } from "lucide-react";
import { DraggableDialog } from "../components/DraggableDialog";
import { formatMoney, formatNumber } from "../utils/formatters";
import { ErrorText, ImageInputWithClipboard, Order, Product, Session, View, addAudit, clipboardImageTypes, createId, fileToDataUrl, listBadgeClass, normalizeProduct, orderStatusLabel, readClipboardImageFile, safeClipboardFileName } from "./shared";

export function ProductDrawer({ open, onClose, product, orders, setView }: {
  open: boolean;
  onClose: () => void;
  product: Product | null;
  orders: Order[];
  setView: (view: View) => void;
}) {
  const related = useMemo(() => {
    if (!product) return [];
    const name = product.name;
    return orders.filter((order) => order.productId === product.id || order.productName === name || order.order_type === name || (order.items || []).some((item) => item.product_name === name));
  }, [product, orders]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  if (!open || !product) return null;

  return (
    <>
      <div className="cd-overlay" onClick={onClose} aria-hidden="true" />
      <div className={`cd-drawer od-drawer${open ? " cd-open" : ""}`} role="dialog" aria-modal="true" aria-label={`تفاصيل المنتج ${product.name}`} tabIndex={-1}><PopupWindowControls onClose={onClose} />
        <div className="od-header">
          <div className="od-header-top">
            <div>
              <h2 className="od-order-num">{product.name}</h2>
              <div className="od-badges">
                <span className={product.active === false ? "badge badge-red" : "badge badge-green"}>{product.active === false ? "غير نشط" : "نشط"}</span>
                {product.quality && <span className="badge badge-blue">{product.quality}</span>}
              </div>
            </div>
          </div>
        </div>
        {(product.productImage || product.logoImage) && (
          <div className="pd-images">
            {product.productImage && <div className="pd-image"><img src={product.productImage} alt={product.name} /></div>}
            {product.logoImage && <div className="pd-image"><img src={product.logoImage} alt="لوجو" /></div>}
          </div>
        )}
        <div className="cd-section">
          <h3 className="cd-section-title"><PackagePlus size={16} /> تفاصيل المنتج</h3>
          <div className="cd-info-grid">
            {product.details && <div className="cd-info-row"><span className="cd-info-label">الوصف</span><span>{product.details}</span></div>}
            {product.logoPlacement && <div className="cd-info-row"><span className="cd-info-label">مكان اللوجو</span><span>{product.logoPlacement}</span></div>}
            {(product.defaultPrice ?? product.price) != null && <div className="cd-info-row"><span className="cd-info-label">السعر الافتراضي</span><span>{formatMoney(Number(product.defaultPrice ?? product.price ?? 0))}</span></div>}
            {product.defaultQuantity != null && <div className="cd-info-row"><span className="cd-info-label">الكمية الافتراضية</span><span>{product.defaultQuantity}</span></div>}
            {product.materials?.length ? <div className="cd-info-row"><span className="cd-info-label">الخامات</span><span>{product.materials.join("، ")}</span></div> : null}
            <div className="cd-info-row"><span className="cd-info-label">عدد الأوردرات</span><span>{related.length}</span></div>
          </div>
        </div>
        {related.length > 0 && (
          <div className="cd-section">
            <h3 className="cd-section-title"><ClipboardList size={16} /> أوردرات تستخدم هذا المنتج ({related.length})</h3>
            <div className="pd-orders">
              {related.slice(0, 10).map((order) => (
                <div key={order.id} className="pd-order">
                  <span className="pd-order-num">#{order.order_number || "بدون رقم"}</span>
                  <span className="pd-order-client">{order.client_name}</span>
                  <span className={listBadgeClass(orderStatusLabel(order))}>{orderStatusLabel(order)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="cd-section cd-actions">
          <button className="cd-action-btn cd-action-primary" onClick={() => { onClose(); setView("addProduct"); }}><Plus size={14} /> تعديل المنتج</button>
        </div>
      </div>
    </>
  );
}

export function ProductManagerPage({ products, setProducts, session }: { products: Product[]; setProducts: React.Dispatch<React.SetStateAction<Product[]>>; session: Session }) {
  const normalizedProducts = products.map(normalizeProduct);
  const emptyProductForm: Product = normalizeProduct({ id: "", name: "", details: "", active: true, status: "active", created_at: "" });
  const [form, setForm] = useState<Product>(emptyProductForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [productImageStatus, setProductImageStatus] = useState("");
  const [productImageActive, setProductImageActive] = useState(false);
  const [productImageSource, setProductImageSource] = useState<"upload" | "clipboard" | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  function setProduct<K extends keyof Product>(key: K, value: Product[K]) {
    setForm((current) => normalizeProduct({ ...current, [key]: value }));
  }

  async function setProductImageFromClipboard(file?: File, source: "upload" | "clipboard" = "clipboard") {
    if (!file) return;
    if (!file.size) {
      setProductImageStatus("ملف الصورة فارغ");
      return;
    }
    if (!clipboardImageTypes.includes(file.type)) {
      setErrors((current) => ({ ...current, productImage: "صيغة صورة المنتج غير مدعومة" }));
      setProductImageStatus("نوع الصورة غير مدعوم");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrors((current) => ({ ...current, productImage: "حجم الملف أكبر من 10MB" }));
      setProductImageStatus("حجم الملف أكبر من 10MB.");
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      setErrors((current) => ({ ...current, productImage: "" }));
      setForm((current) => normalizeProduct({
        ...current,
        productImage: dataUrl,
        productImageName: file.name,
      }));
      setProductImageSource(source);
      setProductImageStatus(source === "clipboard" ? "تم لصق الصورة بحمد الله" : "تم اختيار الصورة بحمد الله");
    } catch {
      setProductImageStatus("حدث خطأ أثناء معالجة الصورة");
    }
  }

  async function pasteProductImage() {
    setProductImageActive(true);
    try {
      await setProductImageFromClipboard(await readClipboardImageFile());
    } catch (error) {
      setProductImageStatus(error instanceof Error ? error.message : "حدث خطأ أثناء لصق الصورة");
    }
  }

  function removeProductImage() {
    setForm((current) => normalizeProduct({ ...current, productImage: "", productImageName: "" }));
    setProductImageStatus("");
    setProductImageSource(undefined);
    setErrors((current) => ({ ...current, productImage: "" }));
  }

  function handleProductPaste(event: React.ClipboardEvent<HTMLFormElement>) {
    if (!(event.target instanceof Element) || !event.target.closest(".image-clipboard-field")) return;
    event.preventDefault();
    if (!productImageActive) {
      setProductImageStatus("اختر خانة الصورة أولاً");
      return;
    }
    const item = Array.from(event.clipboardData.items).find((clipboardItem) => clipboardItem.type.startsWith("image/"));
    if (!item) {
      setProductImageStatus("لا توجد صورة في الحافظة");
      return;
    }
    if (!clipboardImageTypes.includes(item.type)) {
      setProductImageStatus("نوع الصورة غير مدعوم");
      return;
    }
    const file = item.getAsFile();
    if (!file) {
      setProductImageStatus("حدث خطأ أثناء لصق الصورة");
      return;
    }
    setProductImageFromClipboard(new File([file], safeClipboardFileName(file.type), { type: file.type }));
  }

  function validate() {
    const nextErrors: Record<string, string> = {};
    const trimmedName = form.name.trim();
    if (!trimmedName) nextErrors.name = "اسم المنتج مطلوب";
    if (normalizedProducts.some((product) => product.name.trim().toLowerCase() === trimmedName.toLowerCase())) nextErrors.name = "اسم المنتج موجود بالفعل";
    if (!["active", "inactive"].includes(form.status || "")) nextErrors.status = "حالة المنتج غير صحيحة";
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  function resetForm() {
    setForm(emptyProductForm);
    setErrors({});
    setProductImageStatus("");
    setProductImageSource(undefined);
    setProductImageActive(false);
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !validate()) return;
    setSaving(true);
    const now = new Date().toISOString();
    const product = normalizeProduct({
      ...form,
      id: createId(),
      name: form.name.trim(),
      details: form.details.trim(),
      defaultQuantity: 1,
      logoPlacement: "",
      quality: "",
      logoImage: "",
      logoImageName: "",
      active: form.status !== "inactive",
      created_at: now,
    });
    setProducts((current) => [product, ...current]);
    addAudit(session, "PRODUCT_CREATED", "products", product.id, undefined, {
      ...product,
      productImage: "",
      productImageName: "",
      logoImage: "",
      logoImageName: "",
    });
    resetForm();
    window.setTimeout(() => setSaving(false), 300);
  }

  return (
    <div className="stack add-product-page">
      <section className="panel add-product-panel">
        <div className="panel-head"><h2>إضافة منتج</h2></div>
        <form className="order-form compact-form add-product-form" onSubmit={save} onPaste={handleProductPaste}>
          <div className="form-grid product-form-grid">
            <label>اسم المنتج<input value={form.name} onChange={(event) => setProduct("name", event.target.value)} /><ErrorText message={errors.name} /></label>
            <label>التفاصيل<input value={form.details} onChange={(event) => setProduct("details", event.target.value)} /></label>
            <label>الوحدة<input value={form.unit || ""} placeholder="قطعة" maxLength={30} onChange={(event) => setProduct("unit", event.target.value)} /></label>
            <label>الحالة<select value={form.status || "active"} onChange={(event) => setProduct("status", event.target.value as Product["status"])}><option value="active">نشط</option><option value="inactive">غير نشط</option></select><ErrorText message={errors.status} /></label>
            <div className="product-image-field">
              <ImageInputWithClipboard
                label="صورة المنتج"
                value={form.productImage || ""}
                fileName={form.productImageName}
                source={productImageSource}
                active={productImageActive}
                status={productImageStatus}
                pasteLabel="لصق الصورة"
                onActivate={() => setProductImageActive(true)}
                onPaste={pasteProductImage}
                onRemove={removeProductImage}
                onDropFile={(file) => setProductImageFromClipboard(file, "upload")}
              />
              <ErrorText message={errors.productImage} />
            </div>
          </div>
          <div className="form-actions add-product-actions">
            <button className="primary-btn add-product-save" type="submit" disabled={saving}><span>{saving ? "جاري الحفظ..." : "حفظ المنتج"}</span></button>
          </div>
        </form>
      </section>
    </div>
  );
}

/**
 * المنتجات: list and manage products saved through إضافة منتج. Reuses the shared
 * product data layer (setProducts → optimistic save + backend sync), so a new
 * product appears here immediately and edits/deletes persist. Deleting a product
 * never touches historical orders, which keep their own product snapshot.
 */
export function ProductsListPage({ products, setProducts, session }: { products: Product[]; setProducts: React.Dispatch<React.SetStateAction<Product[]>>; session: Session }) {
  const list = products.map(normalizeProduct);
  const [editing, setEditing] = useState<Product | null>(null);
  const [imageActive, setImageActive] = useState(false);
  const [imageStatus, setImageStatus] = useState("");
  const [search, setSearch] = useState("");
  // Match the server rules: PUT is Master/Supervisor, DELETE is Master only.
  const canEdit = ["Master", "Supervisor"].includes(session.role);
  const canDelete = session.role === "Master";

  const filtered = search.trim()
    ? list.filter((product) => `${product.name} ${product.details}`.toLowerCase().includes(search.trim().toLowerCase()))
    : list;

  async function setEditingImage(file?: File, source: "upload" | "clipboard" = "upload") {
    if (!file || !editing) return;
    if (!clipboardImageTypes.includes(file.type)) { setImageStatus("نوع الصورة غير مدعوم"); return; }
    if (file.size > 10 * 1024 * 1024) { setImageStatus("حجم الملف أكبر من 10MB"); return; }
    try {
      const dataUrl = await fileToDataUrl(file);
      setEditing((current) => current ? normalizeProduct({ ...current, productImage: dataUrl, productImageName: file.name }) : current);
      setImageStatus(source === "clipboard" ? "تم بحمد الله لصق الصورة" : "تم بحمد الله اختيار الصورة");
    } catch {
      setImageStatus("تعذرت معالجة الصورة");
    }
  }

  function saveEdit() {
    if (!editing) return;
    const name = editing.name.trim();
    if (!name) return;
    const updated = normalizeProduct({ ...editing, name, details: editing.details.trim(), active: editing.status !== "inactive" });
    setProducts((current) => current.map((product) => product.id === updated.id ? updated : product));
    addAudit(session, "PRODUCT_UPDATED", "products", updated.id, undefined, { ...updated, productImage: "", logoImage: "" });
    setEditing(null);
  }

  function remove(product: Product) {
    if (!window.confirm("هل أنت متأكد من حذف هذا المنتج؟")) return;
    setProducts((current) => current.filter((item) => item.id !== product.id));
    addAudit(session, "PRODUCT_DELETED", "products", product.id);
  }

  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-head"><h2>المنتجات</h2><span className="muted">{formatNumber(list.length)} منتج</span></div>
        <div className="products-toolbar">
          <label className="settings-search"><Search size={18} /><input placeholder="ابحث عن منتج" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        </div>
        <div className="table-wrap accounts-table products-table">
          <table>
            <thead><tr><th>صورة المنتج</th><th>اسم المنتج</th><th>التفاصيل</th><th>الحالة</th><th>الإجراءات</th></tr></thead>
            <tbody>
              {filtered.length === 0 && <tr><td colSpan={5} className="muted" style={{ textAlign: "center" }}>لا توجد منتجات.</td></tr>}
              {filtered.map((product) => (
                <tr key={product.id}>
                  <td>{product.productImage ? <img className="products-thumb" src={product.productImage} alt={product.name} /> : "—"}</td>
                  <td className="products-name">{product.name}</td>
                  <td>{product.details || "—"}</td>
                  <td><span className={product.status === "inactive" ? "badge badge-gray" : "badge badge-green"}>{product.status === "inactive" ? "غير نشط" : "نشط"}</span></td>
                  <td>
                    <div className="settings-row-actions">
                      {canEdit ? <button type="button" className="ghost-btn compact" onClick={() => { setEditing(normalizeProduct(product)); setImageActive(false); setImageStatus(""); }}><Pencil size={15} /> تعديل</button> : null}
                      {canDelete ? <button type="button" className="primary-btn compact danger" onClick={() => remove(product)}><Trash2 size={15} /> حذف</button> : null}
                      {!canEdit && !canDelete ? <span className="muted">—</span> : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {editing ? (
        <DraggableDialog dialogClassName="party-modal product-edit-modal" headClassName="party-modal-head" closeClassName="party-modal-close" ariaLabel="تعديل المنتج" onClose={() => setEditing(null)} title={<h2>تعديل المنتج</h2>}>
          <div className="product-edit-form" onPaste={(event) => {
            if (!imageActive) return;
            const item = Array.from(event.clipboardData.items).find((clip) => clip.type.startsWith("image/"));
            const file = item?.getAsFile();
            if (file) { event.preventDefault(); void setEditingImage(new File([file], safeClipboardFileName(file.type), { type: file.type }), "clipboard"); }
          }}>
            <label className="settings-field"><span>اسم المنتج</span><input value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} /></label>
            <label className="settings-field"><span>التفاصيل</span><input value={editing.details} onChange={(event) => setEditing({ ...editing, details: event.target.value })} /></label>
            <label className="settings-field"><span>الحالة</span><select value={editing.status || "active"} onChange={(event) => setEditing({ ...editing, status: event.target.value as Product["status"] })}><option value="active">نشط</option><option value="inactive">غير نشط</option></select></label>
            <div className="product-image-field">
              <ImageInputWithClipboard
                label="صورة المنتج"
                value={editing.productImage || ""}
                fileName={editing.productImageName}
                active={imageActive}
                status={imageStatus}
                pasteLabel="لصق الصورة"
                onActivate={() => setImageActive(true)}
                onPaste={async () => { try { await setEditingImage(await readClipboardImageFile(), "clipboard"); } catch (error) { setImageStatus(error instanceof Error ? error.message : "تعذر لصق الصورة"); } }}
                onRemove={() => setEditing((current) => current ? normalizeProduct({ ...current, productImage: "", productImageName: "" }) : current)}
                onDropFile={(file) => void setEditingImage(file, "upload")}
              />
            </div>
            <div className="nf-actionbar">
              <button type="button" className="primary-btn" onClick={saveEdit}><Save size={16} /> حفظ التعديلات</button>
              <button type="button" className="ghost-btn" onClick={() => setEditing(null)}><X size={16} /> إلغاء</button>
            </div>
          </div>
        </DraggableDialog>
      ) : null}
    </div>
  );
}
