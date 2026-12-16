import { PopupWindowControls } from "../components/PopupWindowControls";
import { creatorName as orderCreatedBy } from "../lib/creatorName";
import { useEffect, useMemo, useRef, useState } from "react";
import { Building2, Calendar, ClipboardList, Copy, FileText, Mail, MapPin, Phone, Plus, Printer, Search, ShoppingBag, User, Users } from "lucide-react";
import { PartySelect, activePartyNames } from "../components/PartyManager";
import { formatDateArabic, formatMoney, formatNumber, normalizeDigitsToEnglish } from "../utils/formatters";
import { isSewingType } from "../../shared/orderTypes";
import { Customer, ErrorText, Field, Order, Party, ReadonlyText, Session, View, addAudit, canAccessView, createId, hasPermission, isLocalHost, listBadgeClass, nextCustomerCode, normalizedFinishingStatus, normalizedOperationStatus, orderStatusLabel, printDocument, printableRecord, printableTable, useServerAuth } from "./shared";

export function CustomerDrawer({ open, onClose, customerCode, customerName, customers, orders, session, setView, onOrderClick, onOpenAccount }: {
  open: boolean;
  onClose: () => void;
  customerCode: string;
  customerName: string;
  customers: Customer[];
  orders: Order[];
  session: Session;
  setView: (view: View) => void;
  onOrderClick?: (orderId: string) => void;
  /** Opens this customer's accounting page (حساب العميل). */
  onOpenAccount?: (customerId: string) => void;
}) {
  const [drawerQuery, setDrawerQuery] = useState("");
  const [drawerStatus, setDrawerStatus] = useState("");
  const drawerRef = useRef<HTMLDivElement>(null);

  const customer = useMemo(() => {
    if (!customers.length) return null;
    return customers.find((c) => (customerCode && c.client_code === customerCode) || (customerName && c.client_name === customerName)) || null;
  }, [customers, customerCode, customerName]);

  const customerOrders = useMemo(() => {
    if (!customerCode && !customerName) return [];
    return orders.filter((o) => (customerCode && o.client_code === customerCode) || (customerName && o.client_name === customerName));
  }, [orders, customerCode, customerName]);

  const stats = useMemo(() => {
    const total = customerOrders.length;
    const pending = customerOrders.filter((o) => o.order_status === "جديد").length;
    const running = customerOrders.filter((o) => o.order_status === "في التشغيل").length;
    const completed = customerOrders.filter((o) => ["جاهز", "تم التسليم"].includes(o.order_status)).length;
    const cancelled = customerOrders.filter((o) => o.order_status === "مشكلة جودة").length;
    const totalQuantity = customerOrders.reduce((s, o) => s + (o.quantity || 0), 0);
    const totalRevenue = customerOrders.reduce((s, o) => s + (o.total || 0), 0);
    return { total, pending, running, completed, cancelled, totalQuantity, totalRevenue };
  }, [customerOrders]);

  const filteredOrders = useMemo(() => {
    return customerOrders.filter((o) => {
      const matchQ = !drawerQuery || `${o.order_number} ${o.order_type} ${o.productName || ""} ${o.client_name}`.toLowerCase().includes(drawerQuery.toLowerCase());
      const matchS = !drawerStatus || o.order_status === drawerStatus;
      return matchQ && matchS;
    });
  }, [customerOrders, drawerQuery, drawerStatus]);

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

  const displayName = customer?.client_name || customerName || "--";
  const displayCode = customer?.client_code || customerCode || "";
  const displayPhone = customer?.phone || customerOrders[0]?.phone || "";
  const displayEmail = customer?.email || "";
  const displayAddress = customer?.address || "";
  const displayNotes = customer?.notes || "";
  const displaySource = customer?.source_person || "";
  const displayCreatedAt = customer?.created_at || "";
  const initials = displayName.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const copyText = (t: string) => { navigator.clipboard.writeText(t).catch(() => {}); };

  if (!open) return null;

  return (
    <>
      <div className="cd-overlay" onClick={onClose} aria-hidden="true" />
      <div className={`cd-drawer${open ? " cd-open" : ""}`} ref={drawerRef} role="dialog" aria-modal="true" aria-label={`بيانات العميل ${displayName}`} tabIndex={-1}><PopupWindowControls onClose={onClose} />

        <div className="cd-header">
          <div className="cd-avatar">{initials || <User size={24} />}</div>
          <div className="cd-header-info">
            <h2>{displayName}</h2>
            {displayCode && <span className="cd-code">C-{displayCode}</span>}
          </div>
          {customer && onOpenAccount && canAccessView(session, "customerLedger") ? (
            <button type="button" className="cd-account-btn" onClick={() => onOpenAccount(customer.id)}>حساب العميل</button>
          ) : null}
        </div>

        <div className="cd-section">
          <h3 className="cd-section-title"><User size={16} /> بيانات العميل</h3>
          <div className="cd-info-grid">
            {displayPhone && <div className="cd-info-row"><Phone size={14} /><span>{displayPhone}</span><button className="cd-copy-btn" onClick={() => copyText(displayPhone)} title="نسخ"><Copy size={12} /></button></div>}
            {displayEmail && <div className="cd-info-row"><Mail size={14} /><span>{displayEmail}</span></div>}
            {displayAddress && <div className="cd-info-row"><MapPin size={14} /><span>{displayAddress}</span></div>}
            {displaySource && <div className="cd-info-row"><Building2 size={14} /><span>{displaySource}</span></div>}
            {displayNotes && <div className="cd-info-row"><FileText size={14} /><span>{displayNotes}</span></div>}
            {displayCreatedAt && <div className="cd-info-row"><Calendar size={14} /><span>{formatDateArabic(displayCreatedAt)}</span></div>}
          </div>
        </div>

        <div className="cd-section">
          <h3 className="cd-section-title"><ClipboardList size={16} /> الإحصائيات</h3>
          <div className="cd-stats-grid">
            <div className="cd-stat"><span className="cd-stat-value">{stats.total}</span><span className="cd-stat-label">إجمالي</span></div>
            <div className="cd-stat cd-stat-amber"><span className="cd-stat-value">{stats.pending}</span><span className="cd-stat-label">جديد</span></div>
            <div className="cd-stat cd-stat-blue"><span className="cd-stat-value">{stats.running}</span><span className="cd-stat-label">جاري</span></div>
            <div className="cd-stat cd-stat-green"><span className="cd-stat-value">{stats.completed}</span><span className="cd-stat-label">مكتمل</span></div>
            <div className="cd-stat cd-stat-red"><span className="cd-stat-value">{stats.cancelled}</span><span className="cd-stat-label">ملغي</span></div>
            <div className="cd-stat"><span className="cd-stat-value">{formatNumber(stats.totalQuantity)}</span><span className="cd-stat-label">الكمية</span></div>
            <div className="cd-stat"><span className="cd-stat-value cd-revenue">{formatMoney(stats.totalRevenue)}</span><span className="cd-stat-label">الإيراد</span></div>
          </div>
        </div>

        <div className="cd-section">
          <div className="cd-search-bar"><Search size={16} /><input placeholder="بحث برقم الأوردر / المنتج..." value={drawerQuery} onChange={(e) => setDrawerQuery(e.target.value)} /></div>
          <div className="cd-filters">
            {[["", "الكل"], ["جديد", "جديد"], ["في التشغيل", "جاري"], ["جاهز", "جاهز"], ["تم التسليم", "تم التسليم"], ["مشكلة جودة", "ملغي"]].map(([val, label]) => (
              <button key={val} className={`cd-filter-btn${drawerStatus === val ? " active" : ""}`} onClick={() => setDrawerStatus(val)}>{label}</button>
            ))}
          </div>
        </div>

        <div className="cd-section">
          <h3 className="cd-section-title"><ShoppingBag size={16} /> سجل الأوردرات ({filteredOrders.length})</h3>
          <div className="cd-orders-wrap">
            <table className="cd-orders-table">
              <thead><tr><th>رقم الأوردر</th><th className="order-creator-cell">أُضيف بواسطة</th><th>التسليم</th><th>المنتج</th><th>العدد</th><th>الحالة</th><th>التشغيل</th><th>التشطيب</th></tr></thead>
              <tbody>
                {filteredOrders.length === 0 && <tr><td colSpan={8} className="cd-empty">لا توجد أوردرات مطابقة</td></tr>}
                {filteredOrders.map((o) => (
                  <tr key={o.id}>
                    <td className="cd-order-num">{onOrderClick ? <button type="button" className="cd-client-link" onClick={() => onOrderClick(o.id)}>{o.order_number}</button> : o.order_number}</td>
                    <td className="order-creator-cell" title={orderCreatedBy(o)}>{orderCreatedBy(o)}</td>
                    <td>{formatDateArabic(o.delivery_date)}</td>
                    <td>{o.order_type || o.productName || "--"}</td>
                    <td>{o.quantity}</td>
                    <td><span className={listBadgeClass(orderStatusLabel(o))}>{orderStatusLabel(o)}</span></td>
                    <td><span className={listBadgeClass(normalizedOperationStatus(o.operation_status))}>{normalizedOperationStatus(o.operation_status)}</span></td>
                    <td><span className={listBadgeClass(normalizedFinishingStatus(o.finishing_status))}>{normalizedFinishingStatus(o.finishing_status)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="cd-section cd-actions">
          {customer && <button className="cd-action-btn" onClick={() => { onClose(); setView("customers"); }}><Users size={14} /> تعديل العميل</button>}
          <button className="cd-action-btn cd-action-primary" onClick={() => { onClose(); setView("new"); }}><Plus size={14} /> أوردر جديد</button>
          {displayPhone && <a href={`tel:${displayPhone}`} className="cd-action-btn"><Phone size={14} /> اتصال</a>}
          {displayPhone && <button className="cd-action-btn" onClick={() => copyText(displayPhone)}><Copy size={14} /> نسخ الهاتف</button>}
          {displayCode && <button className="cd-action-btn" onClick={() => copyText(`C-${displayCode}`)}><Copy size={14} /> نسخ الكود</button>}
          <button className="cd-action-btn" onClick={() => { printDocument(`بيانات العميل ${displayName}`, printableRecord([["اسم العميل", displayName], ["الكود", displayCode], ["الهاتف", displayPhone], ["البريد", displayEmail], ["العنوان", displayAddress], ["المصدر", displaySource], ["ملاحظات", displayNotes], ["إجمالي الأوردرات", stats.total], ["إجمالي الكمية", stats.totalQuantity], ["إجمالي الإيراد", stats.totalRevenue]]), session); }}><Printer size={14} /> طباعة</button>
          <button className="cd-action-btn" onClick={() => {
            const csv = [["رقم الأوردر", "أُضيف بواسطة", "التسليم", "المنتج", "العدد", "الحالة"]].concat(filteredOrders.map((o) => [o.order_number, orderCreatedBy(o), o.delivery_date, o.order_type || o.productName || "", String(o.quantity), o.order_status]));
            const blob = new Blob([csv.map((r) => r.join(",")).join("\n")], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a"); a.href = url; a.download = `orders-${displayName}.csv`; a.click(); URL.revokeObjectURL(url);
          }}><FileText size={14} /> تصدير</button>
        </div>
      </div>
    </>
  );
}

export function CustomerAccounts({ orders, customers: savedCustomers, session, parties = [], onCustomerClick, onOrderClick }: { orders: Order[]; customers: Customer[]; session: Session; setOrders?: React.Dispatch<React.SetStateAction<Order[]>>; parties?: Party[]; onCustomerClick?: (customerId: string, name: string) => void; onOrderClick?: (orderId: string) => void }) {
  const [search, setSearch] = useState("");
  const [partyFilter, setPartyFilter] = useState("");
  const [debtorOnly, setDebtorOnly] = useState(false);
  const [orderNo, setOrderNo] = useState("");
  const canPrintCustomers = hasPermission(session, "customers.print");
  // True balances from the accounting ledger (includes payments recorded on حساب العميل). The page
  // remounts whenever it is opened, so this is fresh after any payment or new accounting period.
  const [ledgerBalances, setLedgerBalances] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    if (!(useServerAuth || !isLocalHost)) return;
    let active = true;
    fetch("/api/account-balances", { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { balances?: Array<{ customer_id: string; balance: number }> } | null) => {
        if (!active || !payload?.balances) return;
        setLedgerBalances(Object.fromEntries(payload.balances.map((item) => [item.customer_id, Number(item.balance)])));
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  const partyOptions = useMemo(() => {
    const sources = new Set<string>();
    for (const party of parties) { if (party.active !== false && party.name) sources.add(party.name); }
    for (const c of savedCustomers) { if (c.source_person) sources.add(c.source_person); }
    for (const o of orders) { if (o.source_person) sources.add(o.source_person); }
    return Array.from(sources);
  }, [orders, savedCustomers, parties]);

  // One grouped record per customer, with their orders, phone, and outstanding
  // balance (المديونية) = old balance + Σ remaining — the existing financial rule.
  const allCustomers = useMemo(() => {
    const grouped = new Map<string, { id?: string; name: string; code: string; phone: string; email: string; address: string; source: string; old: number; totalOrders: number; paid: number; remaining: number; net: number; orders: Order[] }>();
    for (const customer of savedCustomers) {
      grouped.set(customer.client_code || customer.phone || customer.client_name, { id: customer.id, name: customer.client_name, code: customer.client_code, phone: customer.phone, email: customer.email || "", address: customer.address || "", source: customer.source_person, old: customer.old_balance, totalOrders: 0, paid: 0, remaining: 0, net: customer.old_balance, orders: [] });
    }
    for (const order of orders) {
      if (order.draft) continue;
      const key = order.client_code || order.phone || order.client_name;
      const current = grouped.get(key) ?? { id: order.customer_id || undefined, name: order.client_name, code: order.client_code, phone: order.phone, email: "", address: "", source: order.source_person, old: order.old_balance, totalOrders: 0, paid: 0, remaining: 0, net: 0, orders: [] };
      if (!current.id && order.customer_id) current.id = order.customer_id;
      current.totalOrders += 1;
      // Sewing goes to the sewing factory only; it never counts on the customer's account.
      if (!isSewingType(order.order_type)) {
        current.paid += order.paid;
        current.remaining += order.remaining;
      }
      current.net = Math.round((current.old + current.remaining) * 100) / 100;
      if (!current.source && order.source_person) current.source = order.source_person;
      current.orders.push(order);
      grouped.set(key, current);
    }
    if (ledgerBalances) {
      for (const record of grouped.values()) {
        const exact = record.id ? ledgerBalances[record.id] : undefined;
        if (exact !== undefined) record.net = Math.round(exact * 100) / 100;
      }
    }
    return Array.from(grouped.values());
  }, [orders, savedCustomers, ledgerBalances]);

  // رقم أوردر: locate the order (leading zeros preserved), then its customer key.
  const orderLookup = useMemo(() => {
    const q = orderNo.trim();
    if (!q) return null;
    const strip = (s: string) => s.replace(/^0+/, "");
    const match = orders.find((o) => {
      const num = String(o.order_number ?? "").trim();
      return num === q || (strip(num) !== "" && strip(num) === strip(q));
    });
    if (!match) return { found: false, key: "", order: null as Order | null };
    return { found: true, key: match.client_code || match.phone || match.client_name, order: match };
  }, [orderNo, orders]);

  const needle = search.trim().toLowerCase();
  const customers = useMemo(() => allCustomers.filter((customer) => {
    if (partyFilter && customer.source !== partyFilter) return false;
    if (debtorOnly && customer.net <= 0) return false;
    if (orderLookup) {
      if (!orderLookup.found) return false;
      const key = customer.code || customer.phone || customer.name;
      if (key !== orderLookup.key) return false;
    }
    if (!needle) return true;
    const orderNums = customer.orders.map((o) => String(o.order_number ?? "")).join(" ");
    return `${customer.name} ${customer.code} ${customer.phone} ${customer.email} ${customer.address} ${orderNums}`.toLowerCase().includes(needle);
  }), [allCustomers, partyFilter, debtorOnly, orderLookup, needle]);

  function printAllCustomers() {
    printDocument("طباعة كل العملاء", printableTable(["اسم العميل", "الكود", "الطرف", "الهاتف", "المديونية"], customers.map((customer) => [customer.name, customer.code, customer.source, customer.phone, customer.net])), session, "landscape");
  }

  function clearFilters() {
    setSearch(""); setPartyFilter(""); setDebtorOnly(false); setOrderNo("");
  }

  const hasFilters = Boolean(search || partyFilter || debtorOnly || orderNo);

  if (session.role !== "Master" && session.role !== "Helper") {
    return <section className="panel"><h2>العملاء</h2><p className="muted">لا توجد صلاحية لعرض بيانات العملاء المالية.</p></section>;
  }

  return (
    <section className="panel customers-filter-page">
      <div className="panel-head">
        <h2>العملاء</h2>
        {canPrintCustomers && <button className="ghost-btn compact" type="button" onClick={printAllCustomers}>طباعة الكل</button>}
      </div>
      <div className="customers-filter-bar">
        <label className="cf-control">
          <span>طرف</span>
          <select value={partyFilter} onChange={(e) => setPartyFilter(e.target.value)}>
            <option value="">الكل</option>
            {partyOptions.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <label className="cf-control cf-search">
          <span>بحث</span>
          <input placeholder="اسم / كود / هاتف / رقم أوردر" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <div className="cf-control">
          <span>مدينين</span>
          <button type="button" className={`cf-debtor-btn${debtorOnly ? " active" : ""}`} aria-pressed={debtorOnly} onClick={() => setDebtorOnly((v) => !v)}>
            {debtorOnly ? "✓ مدينين فقط" : "مدينين"}
          </button>
        </div>
        <label className="cf-control">
          <span>رقم أوردر</span>
          <input placeholder="رقم الأوردر" value={orderNo} onChange={(event) => setOrderNo(normalizeDigitsToEnglish(event.target.value))} />
        </label>
        {hasFilters && <button type="button" className="ghost-btn compact cf-clear" onClick={clearFilters}>مسح الفلاتر</button>}
      </div>
      {orderNo.trim() && orderLookup && !orderLookup.found && (
        <p className="cf-note tab-confirm-error">لا يوجد أوردر بهذا الرقم.</p>
      )}
      {orderLookup?.found && orderLookup.order && onOrderClick && customers.some(customer => (customer.code || customer.phone || customer.name) === orderLookup.key) && (
        <p className="cf-note"><button type="button" className="primary-btn compact" onClick={() => onOrderClick(orderLookup.order!.id)}>فتح الأوردر {orderLookup.order.order_number}</button></p>
      )}
      <div className="table-wrap accounts-table customers-filter-table">
        <table>
          <thead><tr>{["اسم العميل", "كود العميل", "طرف", "رقم الهاتف", "المديونية"].map((head) => <th key={head}>{head}</th>)}</tr></thead>
          <tbody>
            {customers.length === 0 && (
              <tr><td colSpan={5} className="muted" style={{ textAlign: "center" }}>{hasFilters ? "لا يوجد عملاء مطابقون للفلاتر." : "لا يوجد عملاء."}</td></tr>
            )}
            {customers.map((customer) => (
              <tr key={customer.code || customer.phone || customer.name}>
                <td>{customer.id && canAccessView(session, "customerLedger") ? <a className="cd-client-link cf-customer-link" href={`#customerLedger/${encodeURIComponent(customer.id)}`} onClick={onCustomerClick ? (event) => { if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); onCustomerClick(customer.id!, customer.name); } : undefined}>{customer.name}</a> : customer.name}</td>
                <td>{customer.code || "—"}</td>
                <td>{customer.source || "—"}</td>
                <td dir="ltr" style={{ textAlign: "right" }}>{customer.phone || "—"}</td>
                <td className={customer.net > 0 ? "cf-debt" : undefined}>{formatMoney(customer.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function AddCustomerPage({ customers, setCustomers, session, parties = [], canManageParties = false, onCreateParty, onUpdateParty, onDirtyChange, registerActions }: { customers: Customer[]; setCustomers: React.Dispatch<React.SetStateAction<Customer[]>>; session: Session; parties?: Party[]; canManageParties?: boolean; onCreateParty?: (name: string) => Promise<void> | void; onUpdateParty?: (id: string, changes: { name?: string; active?: boolean }) => Promise<void> | void; tabId?: string; onDirtyChange?: (dirty: boolean) => void; registerActions?: (actions: { saveForClose: () => Promise<boolean> } | null) => void }) {
  const partyNames = activePartyNames(parties);
  const [party, setParty] = useState(partyNames[0] ?? "");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");
  const selectedParty = party;
  function partyIdByNameAdd(pList: Party[], n: string): string {
    const t = (n ?? "").trim().toLowerCase();
    if (!t) return "";
    const f = pList.find((p) => p.name.trim().toLowerCase() === t);
    return f?.id ?? "";
  }
  const partyId = partyIdByNameAdd(parties, selectedParty);
  const code = nextCustomerCode(customers, selectedParty || partyNames[0] || "");
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;
  const registerActionsRef = useRef(registerActions);
  registerActionsRef.current = registerActions;
  const saveForCloseRef = useRef<() => Promise<boolean>>(async () => true);
  saveForCloseRef.current = async () => {
    if (!name.trim() && !phone.trim() && !email.trim() && !address.trim()) return true;
    return saveCustomer();
  };
  useEffect(() => {
    onDirtyChangeRef.current?.(Boolean(name.trim() || phone.trim() || email.trim() || address.trim()));
  }, [name, phone, email, address]);
  useEffect(() => {
    registerActionsRef.current?.({ saveForClose: () => saveForCloseRef.current() });
    return () => registerActionsRef.current?.(null);
  }, []);
  useEffect(() => {
    if (!party && partyNames.length) setParty(partyNames[0]);
  }, [party, partyNames.length]);
  function saveCustomer(): boolean {
    const normalizedEmail = email.trim().toLowerCase();
    if (!name.trim()) {
      setError("اسم العميل مطلوب");
      return false;
    }
    if (normalizedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError("البريد الإلكتروني غير صحيح");
      return false;
    }
    setError("");
    const customer: Customer = { id: createId(), source_person: selectedParty, source_party_id: partyId || undefined, client_name: name.trim(), client_code: code, phone: phone.trim(), email: normalizedEmail, address: address.trim(), old_balance: 0, notes: "", created_at: new Date().toISOString() };
    setCustomers((current) => [customer, ...current]);
    addAudit(session, "CUSTOMER_CREATED", "customers", customer.id, undefined, customer);
    setName("");
    setPhone("");
    setEmail("");
    setAddress("");
    onDirtyChangeRef.current?.(false);
    return true;
  }
  function submit(event: React.FormEvent) {
    event.preventDefault();
    saveCustomer();
  }
  return (
    <div className="stack add-product-page">
      <section className="panel add-product-panel">
        <div className="panel-head"><h2>إضافة عميل</h2></div>
        <form className="order-form compact-form add-product-form" onSubmit={submit}>
          <div className="form-grid product-form-grid">
            <label>طرف<PartySelect value={party} onChange={setParty} parties={parties} canManage={canManageParties} onCreate={onCreateParty} onUpdate={onUpdateParty} /></label>
            <Field label="اسم العميل" value={name} onChange={setName} />
            <ReadonlyText label="كود العميل" value={code} />
            <Field label="تليفون" value={phone} onChange={setPhone} />
            <Field label="البريد الإلكتروني" type="email" value={email} onChange={setEmail} />
            <Field label="العنوان" value={address} onChange={setAddress} />
          </div>
          <ErrorText message={error} />
          <div className="form-actions add-product-actions">
            <button className="primary-btn add-product-save" type="submit"><span>حفظ العميل</span></button>
          </div>
        </form>
      </section>
    </div>
  );
}
