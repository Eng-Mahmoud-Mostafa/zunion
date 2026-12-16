import { PopupWindowControls } from "../components/PopupWindowControls";
import { roleLabel } from "../../shared/roles";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClipboardList, Copy, Image, ImageOff, Loader2, Lock, LogOut, Mail, Maximize2, Menu, Minus, Plus, User, ZoomIn, ZoomOut, type LucideIcon } from "lucide-react";
import { BrandLogo } from "../components/BrandLogo";
import { formatDateTimeEnglish } from "../utils/formatters";
import { Order, SearchableUser, View, cardIconFor, listBadgeClass, loadAudit, orderStatusLabel } from "./shared";

export const sidebarOpenKey = "zunion-sidebar-open-v1";

export function ActionCard({ title, onClick, icon: Icon }: { title: string; onClick: () => void; icon?: LucideIcon }) {
  const CardIcon = Icon || cardIconFor(title);
  return (
    <button className="action-card" onClick={onClick} type="button">
      <span className="action-copy">
        <strong>{title}</strong>
      </span>
      <span className="action-icon" aria-hidden="true">
        <CardIcon size={26} strokeWidth={2.5} />
      </span>
    </button>
  );
}

/**
 * The in-content menu for a sidebar section: a grid of clickable cards for the
 * section's subpages. Opened when a parent section is clicked, mirroring the
 * sidebar dropdown so users can navigate from either place.
 */
export function SectionMenu({ section, onSelect, canAccess }: { section: SidebarItemConfig; onSelect: (view: View) => void; canAccess: (view: View) => boolean }) {
  const children = (section.children ?? []).filter((child) => child.visible && canAccess(child.id as View));
  return (
    <section className="panel nav-menu-panel">
      <div className="panel-head"><h2>{section.label}</h2></div>
      {children.length === 0 ? (
        <p className="muted">لا توجد صفحات متاحة في هذا القسم.</p>
      ) : (
        <div className="quick-grid nav-menu-grid">
          {children.map((child, index) => (
            <ActionCard key={`${child.id}-${index}`} title={child.label} icon={child.icon} onClick={() => onSelect(child.id as View)} />
          ))}
        </div>
      )}
    </section>
  );
}

export function UserDrawer({ open, onClose, user, orders }: {
  open: boolean;
  onClose: () => void;
  user: SearchableUser | null;
  orders: Order[];
}) {
  const activity = useMemo(() => {
    if (!user) return [];
    return loadAudit().filter((entry) => entry.user_email === user.email).slice(0, 15);
  }, [user]);
  const createdOrders = useMemo(() => (user ? orders.filter((order) => order.created_by === user.email) : []), [user, orders]);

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

  if (!open || !user) return null;

  const initials = (user.fullName || user.username || "؟").split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase();

  return (
    <>
      <div className="cd-overlay" onClick={onClose} aria-hidden="true" />
      <div className={`cd-drawer od-drawer${open ? " cd-open" : ""}`} role="dialog" aria-modal="true" aria-label={`الملف الشخصي ${user.fullName}`} tabIndex={-1}><PopupWindowControls onClose={onClose} />
        <div className="od-header ud-header">
          <div className="ud-avatar">{initials}</div>
          <div className="od-header-top">
            <div>
              <h2 className="od-order-num">{user.fullName || user.username}</h2>
              <div className="od-badges">
                <span className="badge badge-blue">{roleLabel(user.role)}</span>
                <span className={user.status === "inactive" ? "badge badge-red" : "badge badge-green"}>{user.status === "inactive" ? "غير نشط" : "نشط"}</span>
              </div>
            </div>
          </div>
        </div>
        <div className="cd-section">
          <h3 className="cd-section-title"><User size={16} /> المعلومات</h3>
          <div className="cd-info-grid">
            {user.username && <div className="cd-info-row"><span className="cd-info-label">اسم المستخدم</span><span>{user.username}</span></div>}
            {user.email && <div className="cd-info-row"><Mail size={14} /><span>{user.email}</span><button className="cd-copy-btn" onClick={() => navigator.clipboard.writeText(user.email).catch(() => {})} title="نسخ"><Copy size={12} /></button></div>}
            <div className="cd-info-row"><span className="cd-info-label">الدور</span><span>{roleLabel(user.role)}</span></div>
            {user.lastLoginAt && <div className="cd-info-row"><span className="cd-info-label">آخر تسجيل دخول</span><span>{formatDateTimeEnglish(user.lastLoginAt)}</span></div>}
            <div className="cd-info-row"><span className="cd-info-label">أوردرات أنشأها</span><span>{createdOrders.length}</span></div>
          </div>
        </div>
        {createdOrders.length > 0 && (
          <div className="cd-section">
            <h3 className="cd-section-title"><ClipboardList size={16} /> آخر أوردرات أنشأها ({createdOrders.length})</h3>
            <div className="pd-orders">
              {createdOrders.slice(0, 8).map((order) => (
                <div key={order.id} className="pd-order">
                  <span className="pd-order-num">#{order.order_number || "بدون رقم"}</span>
                  <span className="pd-order-client">{order.client_name}</span>
                  <span className={listBadgeClass(orderStatusLabel(order))}>{orderStatusLabel(order)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {activity.length > 0 && (
          <div className="cd-section">
            <h3 className="cd-section-title"><ClipboardList size={16} /> سجل النشاطات ({activity.length})</h3>
            <div className="od-activity-list">
              {activity.map((entry) => (
                <div key={entry.id} className="od-activity-item">
                  <div className="od-activity-dot" />
                  <div className="od-activity-content">
                    <span className="od-activity-action">{entry.action}</span>
                    <span className="od-activity-meta">{entry.entity_type} &middot; {formatDateTimeEnglish(entry.created_at)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

export const VIEWER_MIN_SCALE = 0.05;

export const VIEWER_MAX_SCALE = 8;

export const VIEWER_STEP = 1.25;

/** Internal image tab: zoom in/out, fit to the available area, or show at original size. */
export function ImageViewer({ src, title }: { src: string; title: string }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [mode, setMode] = useState<"fit" | "manual">("fit");
  const [scale, setScale] = useState(1);
  const [failed, setFailed] = useState(false);

  const fitScale = useCallback(() => {
    const stage = stageRef.current;
    if (!stage || !natural || !stage.clientWidth || !stage.clientHeight) return null;
    return Math.min(stage.clientWidth / natural.w, stage.clientHeight / natural.h);
  }, [natural]);

  useEffect(() => {
    setFailed(false);
    setNatural(null);
    const probe = new window.Image();
    probe.onload = () => setNatural({ w: probe.naturalWidth || 1, h: probe.naturalHeight || 1 });
    probe.onerror = () => setFailed(true);
    probe.src = src;
  }, [src]);

  // Keep "fit" fitted while the tab is resized or becomes visible again (hidden tabs measure 0).
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || mode !== "fit") return;
    const apply = () => { const next = fitScale(); if (next) setScale(next); };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [mode, fitScale]);

  const zoomBy = (factor: number) => {
    setMode("manual");
    setScale((current) => Math.min(VIEWER_MAX_SCALE, Math.max(VIEWER_MIN_SCALE, current * factor)));
  };

  return (
    <div className="image-viewer">
      <div className="image-viewer-toolbar" role="toolbar" aria-label="أدوات عرض الصورة">
        <strong className="image-viewer-title">{title}</strong>
        <div className="image-viewer-actions">
          <button type="button" className="ghost-btn compact" onClick={() => zoomBy(VIEWER_STEP)} disabled={!natural || scale >= VIEWER_MAX_SCALE} aria-label="تكبير"><ZoomIn size={15} /> تكبير</button>
          <button type="button" className="ghost-btn compact" onClick={() => zoomBy(1 / VIEWER_STEP)} disabled={!natural || scale <= VIEWER_MIN_SCALE} aria-label="تصغير"><ZoomOut size={15} /> تصغير</button>
          <button type="button" className={`ghost-btn compact${mode === "fit" ? " active" : ""}`} onClick={() => setMode("fit")} disabled={!natural} aria-label="ملاءمة للشاشة"><Maximize2 size={15} /> ملاءمة للشاشة</button>
          <button type="button" className={`ghost-btn compact${mode === "manual" && scale === 1 ? " active" : ""}`} onClick={() => { setMode("manual"); setScale(1); }} disabled={!natural} aria-label="الحجم الأصلي">الحجم الأصلي</button>
          <span className="image-viewer-zoom" dir="ltr">{Math.round(scale * 100)}%</span>
        </div>
      </div>
      <div ref={stageRef} className={`image-viewer-stage${mode === "fit" ? " fit" : ""}`}>
        {failed && <div className="attachment-retry"><ImageOff size={16} /><span>تعذر تحميل الصورة</span></div>}
        {!failed && !natural && <div className="attachment-loading"><Loader2 size={16} className="spin" /><span>جارٍ التحميل…</span></div>}
        {natural && !failed && (
          <img src={src} alt={title} draggable={false} style={{ width: Math.max(1, Math.round(natural.w * scale)), height: Math.max(1, Math.round(natural.h * scale)) }} />
        )}
      </div>
    </div>
  );
}

export type SidebarItemConfig = {
  id: View | string;
  label: string;
  visible: boolean;
  icon: LucideIcon;
  splitParent?: boolean;
  children?: SidebarItemConfig[];
};

export function SidebarItemButton({ item, active, onSelect }: { item: SidebarItemConfig; active: boolean; onSelect: (view: View) => void }) {
  const Icon = item.icon;
  const [locked,setLocked]=useState(false);
  useEffect(()=>{if(item.id!=="finance")return;const abort=new AbortController();fetch("/api/finance/maintenance",{credentials:"include",signal:abort.signal}).then(r=>r.ok?r.json():null).then(data=>setLocked(data?.enabled===true)).catch(()=>{});return()=>abort.abort();},[item.id]);
  return (
    <button type="button" className={`sidebar-item${active ? " active" : ""}`} onClick={() => onSelect(item.id as View)}>
      <span>{item.label}{locked&&<Lock size={13} aria-label="الصيانة مفعلة" />}</span>
      <Icon size={22} />
    </button>
  );
}

export function Sidebar({ items, activeView, drawerOpen, onSelect, onLogout, logoutBusy, onCloseDrawer }: {
  items: SidebarItemConfig[];
  activeView: View;
  drawerOpen: boolean;
  onSelect: (view: View) => void;
  onOpenSection?: (item: SidebarItemConfig) => void;
  onLogout: () => void;
  logoutBusy?: boolean;
  onCloseDrawer: () => void;
}) {
  // Remembered per-section expand/collapse state. An explicit value always wins
  // over the "auto-open because a subpage is active" default, so a user can
  // collapse a section even while one of its pages is open, and the choice sticks
  // across navigation and refresh.
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(sidebarOpenKey);
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try { localStorage.setItem(sidebarOpenKey, JSON.stringify(openSections)); } catch { /* storage unavailable */ }
  }, [openSections]);

  const hasActiveChild = (item: SidebarItemConfig): boolean => {
    return item.children?.some((child) => child.id === activeView) ?? false;
  };

  return (
    <>
      <aside id="zunion-sidebar" className={`sidebar${drawerOpen ? " drawer-open" : ""}`} aria-hidden={!drawerOpen} inert={!drawerOpen}>
        <button type="button" className="hamburger-btn sidebar-hamburger" aria-label="إغلاق القائمة" aria-expanded={drawerOpen} aria-controls="zunion-sidebar" onClick={onCloseDrawer}><Menu size={24} /></button>
        <button type="button" className="sidebar-logo-button logo-secret-button" aria-label="تحديث الصفحة" title="تحديث الصفحة" onClick={() => window.location.reload()}>
          <BrandLogo className="sidebar-logo" />
        </button>
        <nav className="sidebar-menu" aria-label="القائمة الرئيسية">
          {items.map((item) => {
            if (item.children && item.children.length > 0) {
              const childActive = hasActiveChild(item);
              const isOpen = openSections[item.id] ?? (childActive || item.id === activeView);
              const isActive = childActive || item.id === activeView;
              const ToggleIcon = isOpen ? Minus : Plus;
              return (
                <div key={item.id} className={`sidebar-section${isOpen ? " open" : ""}${isActive ? " has-active" : ""}`}>
                  <div className={`sidebar-parent${isActive ? " active" : ""}`}>
                    <button type="button" className="sidebar-parent-nav" aria-expanded={isOpen} aria-controls={`sidebar-submenu-${item.id}`} onClick={() => setOpenSections(prev => ({...prev, [item.id]: !(prev[item.id] ?? (childActive || item.id === activeView))}))}>
                      <span className="sidebar-parent-copy">
                        <item.icon size={22} />
                        <span>{item.label}</span>
                      </span>
                      <span className="sidebar-toggle" aria-hidden="true"><ToggleIcon size={18} /></span>
                    </button>
                  </div>
                  {/* Keep submenu content mounted while collapsed and inaccessible. */}
                  <div id={`sidebar-submenu-${item.id}`} className="sidebar-submenu" aria-hidden={!isOpen} inert={!isOpen}>
                      <div className="sidebar-submenu-inner">
                        {item.children.map((child, index) => (
                          <button key={`${item.id}-${index}`} type="button" tabIndex={isOpen ? 0 : -1} className={`sidebar-subitem${child.id === activeView ? " active" : ""}`} onClick={() => onSelect(child.id as View)}>
                            <child.icon size={18} />
                            <span>{child.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                </div>
              );
            }
            return (
              <SidebarItemButton key={item.id} item={item} active={item.id === activeView} onSelect={onSelect} />
            );
          })}
        </nav>
        <button className="sidebar-logout" type="button" disabled={logoutBusy} aria-busy={logoutBusy} onClick={onLogout}><span>تسجيل الخروج</span><LogOut size={18} /></button>
      </aside>
      <button type="button" className="sidebar-overlay" aria-label="إغلاق القائمة" onClick={onCloseDrawer} />
    </>
  );
}
