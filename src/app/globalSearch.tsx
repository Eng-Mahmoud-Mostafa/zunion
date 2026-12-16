import { uiScale } from "../utils/uiScale";
import { PopupWindowControls } from "../components/PopupWindowControls";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ClipboardList, Clock, Loader2, PackagePlus, Search, Star, User, Users, WifiOff, X, type LucideIcon } from "lucide-react";
import { Customer, ManagedUser, Order, Product, SearchApiResponse, SearchableUser, backendJson, createId, loadManagedUsers, normalizeProduct, orderFromApi } from "./shared";

export const recentSearchesKey = "zunion-local-recent-searches-v1";

export const recentOrdersKey = "zunion-local-recent-orders-v1";

export const recentCustomersKey = "zunion-local-recent-customers-v1";

export const pinnedItemsKey = "zunion-local-pinned-items-v1";

export const searchCacheKey = "zunion-local-search-cache-v1";

export type RecentOrderEntry = { order_number: string; client_name: string; created_at: string };

export type RecentCustomerEntry = { code: string; name: string; created_at: string };

export type PinnedItem = { kind: "order" | "customer" | "product" | "user"; id: string; title: string; subtitle?: string; created_at: string };

export function loadRecentSearches(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(recentSearchesKey) || "[]") as string[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function addRecentSearch(query: string) {
  const clean = query.trim();
  if (!clean) return;
  const next = [clean, ...loadRecentSearches().filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
  try {
    localStorage.setItem(recentSearchesKey, JSON.stringify(next));
  } catch {
    // Best-effort.
  }
}

export function loadRecentOrders(): RecentOrderEntry[] {
  try {
    return JSON.parse(localStorage.getItem(recentOrdersKey) || "[]") as RecentOrderEntry[];
  } catch {
    return [];
  }
}

export function addRecentOrder(entry: RecentOrderEntry) {
  const next = [entry, ...loadRecentOrders().filter((item) => item.order_number !== entry.order_number)].slice(0, 6);
  try {
    localStorage.setItem(recentOrdersKey, JSON.stringify(next));
  } catch {
    // Best-effort.
  }
}

export function loadRecentCustomers(): RecentCustomerEntry[] {
  try {
    return JSON.parse(localStorage.getItem(recentCustomersKey) || "[]") as RecentCustomerEntry[];
  } catch {
    return [];
  }
}

export function addRecentCustomer(entry: RecentCustomerEntry) {
  const next = [entry, ...loadRecentCustomers().filter((item) => item.code !== entry.code)].slice(0, 6);
  try {
    localStorage.setItem(recentCustomersKey, JSON.stringify(next));
  } catch {
    // Best-effort.
  }
}

export function loadPinnedItems(): PinnedItem[] {
  try {
    const list = JSON.parse(localStorage.getItem(pinnedItemsKey) || "[]") as PinnedItem[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function savePinnedItems(items: PinnedItem[]) {
  try {
    localStorage.setItem(pinnedItemsKey, JSON.stringify(items.slice(0, 20)));
  } catch {
    // Best-effort.
  }
}

export function togglePinnedItem(item: Omit<PinnedItem, "created_at">): boolean {
  const current = loadPinnedItems();
  const exists = current.some((pinned) => pinned.kind === item.kind && pinned.id === item.id);
  if (exists) savePinnedItems(current.filter((pinned) => !(pinned.kind === item.kind && pinned.id === item.id)));
  else savePinnedItems([{ ...item, created_at: new Date().toISOString() }, ...current]);
  return !exists;
}

export function searchCacheGet(query: string): { orders: unknown[]; customers: unknown[]; products: unknown[]; users: unknown[] } | null {
  try {
    const cache = JSON.parse(localStorage.getItem(searchCacheKey) || "{}") as Record<string, { at: number; data: unknown }>;
    const hit = cache[query.toLowerCase()];
    if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.data as never;
    return null;
  } catch {
    return null;
  }
}

export function searchCacheSet(query: string, data: unknown) {
  try {
    const cache = JSON.parse(localStorage.getItem(searchCacheKey) || "{}") as Record<string, { at: number; data: unknown }>;
    cache[query.toLowerCase()] = { at: Date.now(), data };
    localStorage.setItem(searchCacheKey, JSON.stringify(Object.fromEntries(Object.entries(cache).slice(-50))));
  } catch {
    localStorage.removeItem(searchCacheKey);
  }
}

export function customerFromApi(row: Record<string, unknown>): Customer {
  return {
    id: String(row.id ?? createId()),
    source_person: String(row.source_party ?? row.source_person ?? ""),
    source_party_id: String(row.source_party_id ?? ""),
    client_name: String(row.name ?? row.client_name ?? ""),
    client_code: String(row.code ?? row.client_code ?? ""),
    phone: String(row.phone ?? ""),
    email: String(row.email ?? ""),
    address: String(row.address ?? ""),
    old_balance: Number(row.old_balance ?? 0),
    notes: String(row.notes ?? ""),
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

export function productFromApi(row: Record<string, unknown>): Product {
  return normalizeProduct({
    id: String(row.id ?? createId()),
    name: String(row.product_name ?? row.name ?? ""),
    details: String(row.details ?? ""),
    active: String(row.status ?? "active") !== "inactive",
    status: String(row.status ?? "active") === "inactive" ? "inactive" : "active",
    logoPlacement: String(row.logo_placement ?? ""),
    defaultQuantity: Number(row.default_quantity ?? 1),
    defaultPrice: row.default_price === null || row.default_price === undefined ? null : Number(row.default_price),
    defaultTotal: row.default_total === null || row.default_total === undefined ? null : Number(row.default_total),
    quality: String(row.quality ?? ""),
    unit: row.unit ? String(row.unit) : undefined,
    productImage: String(row.product_image ?? ""),
    logoImage: String(row.logo_image ?? ""),
    created_at: String(row.created_at ?? new Date().toISOString()),
  });
}

export type SearchKind = "order" | "customer" | "product" | "user";

export type SearchResultItem = {
  kind: SearchKind;
  id: string;
  title: string;
  subtitle: string;
  badge?: string;
  badgeTone?: string;
  order?: Order;
  customer?: Customer;
  product?: Product;
  user?: SearchableUser;
};

export type SearchGroups = { orders: SearchResultItem[]; customers: SearchResultItem[]; products: SearchResultItem[]; users: SearchResultItem[] };

export type SearchTotals = Record<SearchKind, number>;

export const EMPTY_SEARCH_GROUPS: SearchGroups = { orders: [], customers: [], products: [], users: [] };

export const searchSections: Array<{ kind: SearchKind; label: string; icon: LucideIcon }> = [
  { kind: "order", label: "الأوردرات", icon: ClipboardList },
  { kind: "customer", label: "العملاء", icon: Users },
  { kind: "product", label: "المنتجات", icon: PackagePlus },
  { kind: "user", label: "المستخدمون", icon: User },
];

export const groupKeyOf = (kind: SearchKind): keyof SearchGroups => ({ order: "orders", customer: "customers", product: "products", user: "users" }[kind] as keyof SearchGroups);

export const gsKeyOf = (item: { kind: SearchKind; id: string }) => `${item.kind}:${item.id}`;

export function searchText(...values: unknown[]): string[] {
  return values.map((value) => String(value ?? "").toLowerCase().trim()).filter(Boolean);
}

export function scoreMatch(fields: string[], q: string): number {
  let best = 0;
  for (const field of fields) {
    if (!field) continue;
    if (field === q) best = Math.max(best, 100);
    else if (field.startsWith(q)) best = Math.max(best, 60);
    else if (field.includes(q)) best = Math.max(best, 30);
  }
  return best;
}

export function orderStatusTone(status: string): string {
  if (status === "تم التسليم" || status === "جاهز") return "gs-badge-green";
  if (status === "في التشغيل" || status === "في التشطيب" || status === "متأخر") return "gs-badge-amber";
  if (status === "مشكلة جودة") return "gs-badge-red";
  return "gs-badge-gray";
}

export function orderSearchFields(order: Order, customer?: Customer): string[] {
  return searchText(
    order.order_number, order.client_name, order.client_code, order.phone,
    order.source_person, order.created_by, order.order_type, order.productName,
    order.customParty, order.paymentMethod, order.materialsStatus,
    order.delivery_date, order.order_status, order.operation_status, order.finishing_status,
    order.workStage, order.workflow_stage, order.notes, order.internal_notes,
    order.production_notes, order.finishing_notes, order.quality_notes, order.details,
    order.logo_place,
    order.logoName,
    customer?.email, customer?.address,
    ...(order.items || []).map((item) => [item.product_name, item.details, item.quality, item.logo_place]).flat(),
  );
}

export function orderSearchItem(order: Order, customer?: Customer): SearchResultItem {
  return {
    kind: "order",
    id: order.id,
    title: order.order_number ? `#${order.order_number}` : "أوردر بدون رقم",
    subtitle: [order.client_name, order.phone].filter(Boolean).join(" • "),
    badge: order.order_status,
    badgeTone: orderStatusTone(order.order_status),
    order,
  };
}

export function customerSearchItem(customer: Customer): SearchResultItem {
  return {
    kind: "customer",
    id: customer.id,
    title: customer.client_name || "عميل",
    subtitle: [customer.client_code ? `C-${customer.client_code}` : "", customer.phone, customer.email].filter(Boolean).join(" • "),
    badge: "عميل",
    badgeTone: "gs-badge-navy",
    customer,
  };
}

export function productSearchItem(product: Product): SearchResultItem {
  return {
    kind: "product",
    id: product.id,
    title: product.name || "منتج",
    subtitle: product.details || product.quality || "",
    badge: product.active === false ? "غير نشط" : "نشط",
    badgeTone: product.active === false ? "gs-badge-red" : "gs-badge-green",
    product,
  };
}

export function userSearchItem(user: SearchableUser): SearchResultItem {
  return {
    kind: "user",
    id: user.id,
    title: user.fullName || user.username,
    subtitle: [user.role, user.email].filter(Boolean).join(" • "),
    badge: user.role,
    badgeTone: "gs-badge-navy",
    user,
  };
}

export function managedToSearchable(managed: ManagedUser): SearchableUser {
  return { id: managed.id, username: managed.username, fullName: managed.fullName, email: managed.email, role: managed.role, status: managed.status, lastLoginAt: managed.lastLoginAt };
}

export function serverUserToSearchable(row: Record<string, unknown>): SearchableUser {
  return {
    id: String(row.id ?? ""),
    username: String(row.username ?? ""),
    fullName: String(row.full_name ?? ""),
    email: String(row.email ?? ""),
    role: String(row.role ?? ""),
    status: row.is_active === false ? "inactive" : "active",
    lastLoginAt: String(row.last_login_at ?? ""),
  };
}

export function localSearchAll(q: string, orders: Order[], customers: Customer[], products: Product[], users: SearchableUser[]) {
  const needle = q.trim().toLowerCase();
  const orderMatches = orders
    .map((order) => {
      const customer = customers.find((item) => item.client_code === order.client_code);
      return { score: scoreMatch(orderSearchFields(order, customer), needle), order, customer };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || String(b.order.created_at).localeCompare(String(a.order.created_at)));
  const customerMatches = customers
    .map((customer) => ({ score: scoreMatch(searchText(customer.client_name, customer.client_code, customer.phone, customer.email, customer.address, customer.source_person, customer.notes), needle), customer }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
  const productMatches = products
    .map((product) => ({ score: scoreMatch(searchText(product.name, product.id, product.details, product.quality, product.status, product.logoPlacement, ...(product.materials || []), ...(product.operationMethods || [])), needle), product }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
  const userMatches = users
    .map((user) => ({ score: scoreMatch(searchText(user.fullName, user.username, user.email, user.role), needle), user }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
  return {
    groups: {
      orders: orderMatches.map((entry) => orderSearchItem(entry.order, entry.customer)),
      customers: customerMatches.map((entry) => customerSearchItem(entry.customer)),
      products: productMatches.map((entry) => productSearchItem(entry.product)),
      users: userMatches.map((entry) => userSearchItem(entry.user)),
    },
    totals: { order: orderMatches.length, customer: customerMatches.length, product: productMatches.length, user: userMatches.length },
  };
}

export function mapServerResults(result: SearchApiResponse, customers: Customer[]) {
  const orders = (result.orders || []).map(orderFromApi);
  return {
    groups: {
      orders: orders.map((order) => orderSearchItem(order, customers.find((item) => item.client_code === order.client_code))),
      customers: (result.customers || []).map(customerFromApi).map(customerSearchItem),
      products: (result.products || []).map(productFromApi).map(productSearchItem),
      users: (result.users || []).map(serverUserToSearchable).map(userSearchItem),
    },
    totals: {
      order: Number(result.ordersTotal ?? orders.length),
      customer: Number(result.customersTotal ?? (result.customers || []).length),
      product: Number(result.productsTotal ?? (result.products || []).length),
      user: Number(result.usersTotal ?? (result.users || []).length),
    },
  };
}

export function highlightText(text: string, q: string): React.ReactNode {
  const needle = (q || "").trim().toLowerCase();
  if (!needle || !text) return text;
  const hay = String(text);
  const lower = hay.toLowerCase();
  const parts: React.ReactNode[] = [];
  let index = 0;
  for (;;) {
    const pos = lower.indexOf(needle, index);
    if (pos === -1) break;
    if (pos > index) parts.push(hay.slice(index, pos));
    parts.push(<mark className="gs-mark" key={pos}>{hay.slice(pos, pos + needle.length)}</mark>);
    index = pos + needle.length;
  }
  if (index < hay.length) parts.push(hay.slice(index));
  return parts.length > 0 ? parts : hay;
}

export function GlobalSearchBar({ orders, customers, products, onOrderClick, onCustomerClick, onProductClick, onUserClick }: {
  orders: Order[];
  customers: Customer[];
  products: Product[];
  onOrderClick: (orderNumber: string) => void;
  onCustomerClick: (code: string, name: string) => void;
  onProductClick: (product: Product) => void;
  onUserClick: (user: SearchableUser) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<SearchGroups>(EMPTY_SEARCH_GROUPS);
  const [totals, setTotals] = useState<SearchTotals>({ order: 0, customer: 0, product: 0, user: 0 });
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [pinnedVersion, setPinnedVersion] = useState(0);
  const [panelPos, setPanelPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const localCacheRef = useRef<{ groups: SearchGroups; totals: SearchTotals } | null>(null);
  const debounceRef = useRef<number | null>(null);
  const querySeqRef = useRef(0);

  const users = useMemo<SearchableUser[]>(() => loadManagedUsers().map(managedToSearchable), []);
  const pinnedSet = useMemo(() => new Set(loadPinnedItems().map((item) => gsKeyOf(item))), [query, pinnedVersion]);
  const recentSearches = loadRecentSearches();
  const recentOrders = loadRecentOrders();
  const recentCustomers = loadRecentCustomers();
  const pinned = loadPinnedItems();

  useEffect(() => {
    if (!open) return;
    const onResize = () => setOpen(false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handler = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", handler);
    return () => window.removeEventListener("mousedown", handler);
  }, [open]);

  function togglePanel() {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = wrapRef.current?.getBoundingClientRect();
    if (rect) {
      const scale = uiScale();
      const width = Math.min(500, window.innerWidth / scale - 28);
      const left = Math.max(12, Math.min(rect.left / scale, window.innerWidth / scale - width - 12));
      setPanelPos({ top: rect.bottom / scale + 12, left, width });
    } else {
      setPanelPos({ top: 64, left: 12, width: 500 });
    }
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setServerError(false);
    setActiveIndex(-1);
    inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      querySeqRef.current += 1;
      setLoading(false);
      setServerError(false);
      setGroups(EMPTY_SEARCH_GROUPS);
      setTotals({ order: 0, customer: 0, product: 0, user: 0 });
      setActiveIndex(-1);
      return;
    }
    const seq = ++querySeqRef.current;
    setActiveIndex(-1);
    setServerError(false);
    setLoading(true);
    const local = localSearchAll(q, orders, customers, products, users);
    localCacheRef.current = { groups: local.groups, totals: local.totals };
    setGroups(local.groups);
    setTotals(local.totals);
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      if (seq !== querySeqRef.current) return;
      const cached = searchCacheGet(q);
      if (cached) {
        const server = mapServerResults(cached as SearchApiResponse, customers);
        if (server) {
          setGroups(server.groups);
          setTotals(server.totals);
        }
        setLoading(false);
        return;
      }
      backendJson<SearchApiResponse>(`/api/search?q=${encodeURIComponent(q)}`)
        .then((result) => {
          if (seq !== querySeqRef.current) return;
          const server = mapServerResults(result, customers);
          if (server) {
            searchCacheSet(q, result);
            setGroups(server.groups);
            setTotals(server.totals);
          }
        })
        .catch(() => { if (seq === querySeqRef.current) setServerError(true); })
        .finally(() => { if (seq === querySeqRef.current) setLoading(false); });
    }, 300);
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [query, orders, customers, products, users]);

  const flatItems = useMemo(() => {
    const list: SearchResultItem[] = [];
    for (const section of searchSections) {
      list.push(...groups[groupKeyOf(section.kind)].slice(0, 5));
    }
    return list;
  }, [groups]);
  const flatIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    flatItems.forEach((item, index) => map.set(gsKeyOf(item), index));
    return map;
  }, [flatItems]);

  useEffect(() => {
    if (activeIndex < 0 || !resultsRef.current) return;
    resultsRef.current.querySelector(`[data-gs-index="${activeIndex}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  function openItem(item: SearchResultItem) {
    if (query.trim()) addRecentSearch(query);
    setOpen(false);
    setActiveIndex(-1);
    if (item.kind === "order" && item.order) {
      addRecentOrder({ order_number: item.order.order_number, client_name: item.order.client_name, created_at: new Date().toISOString() });
      onOrderClick(item.order.order_number);
    } else if (item.kind === "customer" && item.customer) {
      addRecentCustomer({ code: item.customer.client_code, name: item.customer.client_name, created_at: new Date().toISOString() });
      onCustomerClick(item.customer.client_code, item.customer.client_name);
    } else if (item.kind === "product" && item.product) {
      onProductClick(item.product);
    } else if (item.kind === "user" && item.user) {
      onUserClick(item.user);
    }
  }

  function togglePin(item: SearchResultItem) {
    togglePinnedItem({ kind: item.kind, id: item.id, title: item.title, subtitle: item.subtitle });
    setPinnedVersion((v) => v + 1);
  }

  function resolvePinned(pinned: PinnedItem): SearchResultItem | null {
    if (pinned.kind === "order") {
      const order = orders.find((o) => o.order_number === pinned.id || o.id === pinned.id);
      return order ? orderSearchItem(order, customers.find((c) => c.client_code === order.client_code)) : null;
    }
    if (pinned.kind === "customer") {
      const customer = customers.find((c) => c.client_code === pinned.id);
      return customer ? customerSearchItem(customer) : null;
    }
    if (pinned.kind === "product") {
      const product = products.find((p) => p.id === pinned.id);
      return product ? productSearchItem(product) : null;
    }
    if (pinned.kind === "user") {
      const user = users.find((u) => u.username === pinned.id || u.email === pinned.id);
      return user ? userSearchItem(user) : null;
    }
    return null;
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setActiveIndex((current) => (flatItems.length ? Math.min(flatItems.length - 1, current + 1) : -1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) => (flatItems.length ? Math.max(0, current - 1) : -1));
    } else if (event.key === "Enter") {
      if (activeIndex >= 0 && flatItems[activeIndex]) openItem(flatItems[activeIndex]);
    } else if (event.key === "Escape" || event.key === "Tab") {
      setOpen(false);
      setActiveIndex(-1);
      if (event.key === "Escape") inputRef.current?.blur();
    }
  }

  const totalResults = totals.order + totals.customer + totals.product + totals.user;
  const showEmpty = !query.trim();

  return (
    <div className="gs-bar" ref={wrapRef}>
      <button type="button" className="gs-trigger" onClick={togglePanel} aria-haspopup="dialog" aria-expanded={open} aria-label="بحث">
        <Search size={18} />
        <span>بحث</span>
      </button>

      {open && (
        <div className="gs-panel" role="dialog" aria-label="البحث الشامل" style={panelPos ? { top: panelPos.top, left: panelPos.left, width: panelPos.width } : undefined}><PopupWindowControls onClose={() => setOpen(false)} />
          <div className="gs-panel-head">
            <Search size={18} className="gs-panel-icon" />
            <input
              ref={inputRef}
              className="gs-input"
              id="gs-search-input"
              type="text"
              value={query}
              placeholder="ابحث في الأوردرات، العملاء، المنتجات، المستخدمين..."
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onKeyDown}
              aria-label="البحث الشامل"
              autoComplete="off"
              spellCheck={false}
            />
            {loading && <Loader2 size={16} className="gs-spinner" />}
            {query && !loading && <button className="gs-clear" type="button" onClick={() => { setQuery(""); inputRef.current?.focus(); }} aria-label="مسح البحث"><X size={15} /></button>}
          </div>
          <div className="gs-panel-body" ref={resultsRef}>
          {showEmpty ? (
            <div className="gs-empty">
              <div className="gs-empty-grid">
                <div className="gs-empty-section">
                  <h3><Clock size={13} /> البحثات الأخيرة</h3>
                  {recentSearches.length ? (
                    <div className="gs-chips">
                      {recentSearches.map((item) => <button key={item} type="button" className="gs-chip" onClick={() => { setQuery(item); inputRef.current?.focus(); }}><Search size={12} /> {item}</button>)}
                    </div>
                  ) : <p className="gs-empty-note">لا توجد بحثات سابقة بعد</p>}
                </div>
                <div className="gs-empty-section">
                  <h3><Star size={13} /> عناصر مثبتة</h3>
                  {pinned.length ? (
                    <ul className="gs-recent gs-pinned">
                      {pinned.slice(0, 5).map((item) => {
                        const resolved = resolvePinned(item);
                        return (
                          <li key={gsKeyOf(item)}>
                            <button type="button" onClick={() => { if (resolved) openItem(resolved); else setOpen(false); }}>
                              <span className="gs-recent-name">{item.title}</span>
                              <span className="gs-recent-sub">{item.subtitle || item.kind}</span>
                            </button>
                            <button className="gs-unpin" type="button" aria-label="إزالة التثبيت" onClick={() => togglePin(resolved || ({ kind: item.kind, id: item.id, title: item.title, subtitle: item.subtitle } as SearchResultItem))}><X size={12} /></button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : <p className="gs-empty-note">ثبّت العناصر المهمة من نتائج البحث للوصول السريع إليها</p>}
                </div>
                <div className="gs-empty-section">
                  <h3><ClipboardList size={13} /> آخر الأوردرات المفتوحة</h3>
                  {recentOrders.length ? (
                    <ul className="gs-recent">
                      {recentOrders.map((entry) => (
                        <li key={entry.order_number}>
                          <button type="button" onClick={() => onOrderClick(entry.order_number)}>
                            <span className="gs-recent-num">#{entry.order_number}</span>
                            <span className="gs-recent-sub">{entry.client_name}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="gs-empty-note">لا يوجد</p>}
                </div>
                <div className="gs-empty-section">
                  <h3><Users size={13} /> عملاء تم عرضهم مؤخراً</h3>
                  {recentCustomers.length ? (
                    <ul className="gs-recent">
                      {recentCustomers.map((entry) => (
                        <li key={entry.code}>
                          <button type="button" onClick={() => onCustomerClick(entry.code, entry.name)}>
                            <span className="gs-recent-name">{entry.name}</span>
                            <span className="gs-recent-sub">C-{entry.code}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="gs-empty-note">لا يوجد</p>}
                </div>
              </div>
            </div>
          ) : (
            <>
              {!loading && totalResults === 0 && !serverError && <div className="gs-no-results">لا توجد نتائج مطابقة لـ "{query}"</div>}
              {!loading && totalResults === 0 && serverError && <div className="gs-no-results gs-error-note"><WifiOff size={16} /> تعذر الاتصال بالخادم، عرض نتائج محلية فقط</div>}
              {searchSections.map((section) => {
                const kind = section.kind;
                const groupKey = groupKeyOf(kind);
                const fullCount = totals[kind];
                const shown = groups[groupKey].slice(0, 5);
                if (shown.length === 0) return null;
                const Icon = section.icon;
                return (
                  <div className="gs-group" key={kind}>
                    <div className="gs-group-head">
                      <span className="gs-group-icon"><Icon size={13} /></span>
                      <span className="gs-group-label">{section.label}</span>
                      <span className="gs-group-count">{fullCount}</span>
                    </div>
                    <ul className="gs-list">
                      {shown.map((item) => {
                        const key = gsKeyOf(item);
                        const index = flatIndexMap.get(key) ?? -1;
                        const isActive = index === activeIndex;
                        const isPinned = pinnedSet.has(key);
                        const ItemIcon = section.icon;
                        return (
                          <li key={key} className={`gs-result${isActive ? " active" : ""}`} data-gs-index={index >= 0 ? index : undefined}>
                            <button type="button" className="gs-result-main" onClick={() => openItem(item)} onMouseEnter={() => index >= 0 && setActiveIndex(index)}>
                              <span className="gs-result-icon"><ItemIcon size={15} /></span>
                              <span className="gs-result-body">
                                <span className="gs-result-title">{highlightText(item.title, query)}</span>
                                {item.subtitle && <span className="gs-result-subtitle">{highlightText(item.subtitle, query)}</span>}
                              </span>
                              {item.badge && <span className={`gs-result-badge ${item.badgeTone || "gs-badge-gray"}`}>{item.badge}</span>}
                            </button>
                            <button type="button" className={`gs-pin${isPinned ? " pinned" : ""}`} onClick={() => togglePin(item)} aria-label={isPinned ? "إلغاء التثبيت" : "تثبيت"}><Star size={14} /></button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </>
          )}
          </div>
          <div className="gs-footer">
            <span className="gs-footer-hint"><kbd>↑</kbd><kbd>↓</kbd> للتنقل</span>
            <span className="gs-footer-hint"><kbd>Enter</kbd> للفتح</span>
            <span className="gs-footer-hint"><kbd>Esc</kbd> للإغلاق</span>
          </div>
        </div>
      )}
    </div>
  );
}
