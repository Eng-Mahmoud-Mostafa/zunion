import ThemeToggle from "./components/ThemeToggle";
import ToolsMenu from "./components/ToolsMenu";
import { uiScale } from "./utils/uiScale";
import { PopupWindowControls } from "./components/PopupWindowControls";
import FinancialWorkspaces from "./components/FinancialWorkspaces";
import { showToast } from "./utils/successToast";
import { creatorName as orderCreatedBy } from "./lib/creatorName";
import { logoutKey, clearAuthCaches } from "./lib/authLifecycle";
import { subscribeProductionChanges } from "./lib/productionSync";
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Archive, BarChart3, Bell, CalendarClock, ClipboardList, Clock, Cog, History, Download, Eye, FilePlus, FileText, Home, Image, Landmark, LayoutDashboard, LayoutGrid, Loader2, Menu, PackagePlus, Printer, QrCode, Search, Scissors, Settings, ShoppingBag, UserPlus, Users, WalletCards, Wrench, type LucideIcon } from "lucide-react";
import { BrandLogo } from "./components/BrandLogo";
import CustomerLedgerPage from "./components/CustomerLedgerPage";
import CustomerAccountsPage from "./components/CustomerAccountsPage";
import { DraggableDialog } from "./components/DraggableDialog";
import StockPage from "./components/StockPage";
import PurchasesPage from "./components/PurchasesPage";
import SettingsPage, { type SettingsCapabilities } from "./components/SettingsPage";
import { formatDateArabic, formatDateTimeCairo, formatMoney, formatNumber, normalizeDigitsToEnglish } from "./utils/formatters";
import { getMonthlyFinancialStats, type DbOrder, type DbTransaction } from "./services/statsService";
import { pollWhileVisible } from "./lib/polling";
import { type PermissionKey } from "../shared/permissions";
import { Customer, EmailText, EmptyRow, ErrorPanel, LoadingPanel, MachineRecord, ManagedRole, Order, OrderStatus, OrdersListRecord, Party, Product, Role, SearchableUser, Session, StatCard, View, WorkflowStage, addAudit, apiStatusFromOrder, auditKey, authRejectedEvent, backendJson, calculate, canAccessView, compactAuditValue, createId, firstAllowedView, formatDisplayDate, hasPermission, isLocalHost, knownViews, limitedToSectionsOnly, loadAudit, managedRolesKey, maxAuditEntries, nextCustomerCode, normalizeMaterialsStatus, normalizeProduct, normalizedFinishingStatus, normalizedOperationStatus, orderDisplayType, orderFromApi, orderQrUrl, useServerAuth, valueText } from "./app/shared";
import { Login, OptionalPasswordChangePanel, sessionKey } from "./app/auth";
import { OrderDetailsDrawer, printOrderClean, printOrderDocument } from "./app/orderDetails";
import { customerFromApi, productFromApi } from "./app/globalSearch";
import { Dashboard, daysUntil, orderClientName, orderParty } from "./app/dashboard";
import { DraftsPage, OrderForm, OrderHistory, QrImage, downloadOrderQr, historyValueText } from "./app/orderForm";
import { OrdersPage, PrintingRow, SearchPage, SewingRow, WorkerSpreadRow, orderDisplayClient, orderDisplayLogo, orderDisplayNumber, orderDisplayQuantity, orderReadyStatus, roleOrders } from "./app/ordersPage";
import { ImageViewer, SectionMenu, Sidebar, SidebarItemConfig, UserDrawer } from "./app/layout";
import { AddCustomerPage, CustomerAccounts, CustomerDrawer } from "./app/customers";
import { ProductDrawer, ProductManagerPage, ProductsListPage } from "./app/products";
import { MachineDistributionPage } from "./app/machineDistribution";
import { ArchivePage } from "./app/archive";
import { FinancePageModern } from "./app/finance";
import { AuditLog, ImportExport, ReportsPage } from "./app/reports";
import { AttendancePage } from "./app/attendance";

type AppNotification = { id: string; kind: string; title: string; body: string; target_kind: string; target_id: string | null; created_at: string; read_at: string | null };

type NotificationFeed = { notifications: AppNotification[]; unreadCount: number };

type FinanceRecord = {
  id: string;
  kind: "expense" | "income";
  month: string;
  type: string;
  quantity: number;
  price: number;
  total: number;
  from_name: string;
  value: number;
  reason: string;
  created_at: string;
};

type Alert = { label: string; order: Order; tone?: "late" };

const allowedEmail = "mahmoudmostafa3104@gmail.com";

const storageKey = "zunion-local-orders-v2";

const customersKey = "zunion-local-customers-v1";

const financeKey = "zunion-local-finance-v1";

const productsKey = "zunion-local-products-v1";

const partiesKey = "zunion-local-parties-v1";

const defaultParties: Party[] = [];

function normalizeParty(row: Record<string, unknown>, index = 0): Party {
  return {
    id: String(row.id ?? createId()),
    name: String(row.name ?? ""),
    position: Number(row.position ?? index),
    active: row.active === undefined ? true : Boolean(row.active),
  };
}

const WORKER_DEPARTMENT_LABELS: Record<string, string> = {
  operation: "تشغيل تطريز",
  sewing: "الخياطه",
  printing: "الطباعه",
  finishing: "التشطيب",
};

function workerDepartmentLabel(department: string): string {
  return WORKER_DEPARTMENT_LABELS[department] ?? department;
}

const permissionGroups: Array<{ group: string; permissions: Array<{ key: PermissionKey; label: string; action: string }> }> = [
  { group: "الرئيسية", permissions: [
    { key: "dashboard.view", label: "الرئيسية", action: "عرض" },
    { key: "orders.view", label: "متابعة أوردرات", action: "عرض" },
    { key: "orders.create", label: "أوردر جديد", action: "إضافة" },
    { key: "orders.edit", label: "الأوردرات", action: "تعديل" },
    { key: "orders.delete", label: "الأوردرات", action: "حذف" },
    { key: "orders.print", label: "الأوردرات", action: "طباعة" },
    { key: "orders.open", label: "فتح تفاصيل الأوردر من التشغيل", action: "عرض فقط" },
    { key: "orders.openFinishing", label: "فتح تفاصيل الأوردر من التشطيب", action: "عرض فقط" },
  ] },
  { group: "العملاء", permissions: [
    { key: "customers.view", label: "بيانات العملاء", action: "عرض" },
    { key: "customers.create", label: "إضافة عميل", action: "إضافة" },
    { key: "customers.edit", label: "العملاء", action: "تعديل" },
    { key: "customers.delete", label: "العملاء", action: "حذف" },
    { key: "customers.print", label: "العملاء", action: "طباعة" },
  ] },
  { group: "المشتريات", permissions: [
    { key: "purchases.view", label: "طلبات الشراء", action: "عرض" },
    { key: "purchases.create", label: "طلبات الشراء", action: "كتابة طلب" },
    { key: "purchases.approve", label: "طلبات الشراء", action: "موافقة / رفض" },
    { key: "purchases.fulfill", label: "طلبات الشراء", action: "إقفال (تم + السعر)" },
  ] },
  { group: "المخزن", permissions: [
    { key: "stock.view", label: "المخزن", action: "عرض" },
    { key: "stock.request", label: "المخزن", action: "طلب منتج" },
    { key: "stock.adjust", label: "كميات المخزن", action: "تغيير الكمية" },
    { key: "stock.fulfill", label: "طلبات المخزن", action: "رد (متوفر/رفض)" },
  ] },
  { group: "المنتجات", permissions: [
    { key: "products.view", label: "بيانات المنتجات", action: "عرض" },
    { key: "products.create", label: "إضافة منتج", action: "إضافة" },
    { key: "products.edit", label: "المنتجات", action: "تعديل" },
    { key: "products.delete", label: "المنتجات", action: "حذف" },
    { key: "products.print", label: "المنتجات", action: "طباعة" },
  ] },
  { group: "مصروفات وإيرادات", permissions: [
    { key: "expenses.view", label: "عرض المصروفات", action: "عرض" },
    { key: "expenses.create", label: "إضافة مصروف", action: "إضافة" },
    { key: "expenses.print", label: "المصروفات", action: "طباعة" },
    { key: "revenues.view", label: "عرض الإيرادات", action: "عرض" },
    { key: "revenues.create", label: "إضافة إيراد", action: "إضافة" },
    { key: "revenues.print", label: "الإيرادات", action: "طباعة" },
    { key: "dailyAccounts.view", label: "الحسابات اليومية", action: "عرض" },
    { key: "salaries.view", label: "المرتبات", action: "عرض" },
  ] },
  { group: "التشغيل", permissions: [
    { key: "operation.view", label: "أوردرات التشغيل", action: "عرض" },
    { key: "operation.update", label: "حالة التشغيل", action: "تغيير حالة" },
    { key: "operation.upload", label: "ملفات التشغيل", action: "رفع ملفات" },
    { key: "operation.print", label: "التشغيل", action: "طباعة" },
  ] },
  { group: "التشطيب", permissions: [
    { key: "finishing.view", label: "أوردرات التشطيب", action: "عرض" },
    { key: "finishing.update", label: "حالة التشطيب", action: "تغيير حالة" },
    { key: "finishing.upload", label: "ملفات التشطيب", action: "رفع ملفات" },
    { key: "finishing.print", label: "التشطيب", action: "طباعة" },
  ] },
  { group: "التقارير والإعدادات", permissions: [
    { key: "reports.view", label: "التقارير", action: "عرض" },
    { key: "reports.print", label: "التقارير", action: "طباعة" },
    { key: "import.export", label: "الاستيراد والتصدير", action: "تصدير" },
    { key: "settings.view", label: "الإعدادات", action: "عرض" },
    { key: "machines.create", label: "الماكينات", action: "إضافة" },
    { key: "machines.edit", label: "الماكينات", action: "تعديل وتفعيل وإيقاف" },
    { key: "audit.view", label: "سجل العمليات", action: "عرض" },
    { key: "users.view", label: "إدارة المستخدمين", action: "عرض" },
    { key: "users.create", label: "المستخدمين", action: "إضافة" },
    { key: "users.edit", label: "المستخدمين", action: "تعديل" },
    { key: "users.deactivate", label: "المستخدمين", action: "إيقاف/تفعيل" },
    { key: "users.delete", label: "المستخدمين", action: "حذف" },
    { key: "users.resetPassword", label: "كلمة مرور المستخدمين", action: "تغيير" },
    { key: "users.resetAllPasswords", label: "كل كلمات المرور", action: "إعادة تعيين" },
    { key: "roles.view", label: "الأدوار", action: "عرض" },
    { key: "roles.create", label: "الأدوار", action: "إضافة" },
    { key: "roles.edit", label: "الأدوار", action: "تعديل" },
    { key: "roles.delete", label: "الأدوار", action: "حذف" },
    { key: "permissions.manage", label: "الصلاحيات", action: "إدارة" },
  ] },
];

const roleByEmail: Record<string, Role> = {
  "mahmoudmostafa3104@gmail.com": "Master",
  "mahmoudelwensh2007@gmail.com": "Helper",
  "mahmoudodo20072021@gmail.com": "Worker",
  "mahmoud.foly.2007@gmail.com": "Finish",
};

function saveManagedRoles(roles: ManagedRole[]) {
  localStorage.setItem(managedRolesKey, JSON.stringify(roles));
}

const workflowStages: WorkflowStage[] = ["أوردر جديد", "يروح للتشغيل", "التشغيل", "يروح للتشطيب", "التشطيب", "الشغل جاهز", "تم التسليم"];

function materialStatusLabel(value: unknown) {
  const normalized = normalizeMaterialsStatus(value);
  if (normalized === "available") return "متوفرة";
  if (normalized === "unavailable") return "غير متوفرة";
  return "—";
}

function loadSession(): Session | null {
  try {
    const session = JSON.parse(localStorage.getItem(sessionKey) || "null") as Session | null;
    if (!session || new Date(session.expiresAt).getTime() <= Date.now()) {
      localStorage.removeItem(sessionKey);
      return null;
    }
    return session;
  } catch {
    localStorage.removeItem(sessionKey);
    return null;
  }
}

function migrateLegacyStorage() {
  // Compact the audit cache (the source of the localStorage quota error) so any
  // previously stored base64 image payloads are dropped from history entries.
  try {
    const audit = loadAudit().map((entry) => ({
      ...entry,
      old_value: entry.old_value === undefined ? undefined : compactAuditValue(entry.old_value),
      new_value: entry.new_value === undefined ? undefined : compactAuditValue(entry.new_value),
    }));
    if (audit.length) {
      localStorage.setItem(auditKey, JSON.stringify(audit.slice(0, maxAuditEntries)));
    }
  } catch {
    try {
      localStorage.removeItem(auditKey);
    } catch {
      // Ignore.
    }
  }
}

migrateLegacyStorage();

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(",");
  const mime = /data:(.*?)(;|$)/.exec(header)?.[1] || "image/jpeg";
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: mime });
}

function normalizeInputDigits(event: React.FormEvent<HTMLElement>) {
  const target = event.target;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
  const nextValue = normalizeDigitsToEnglish(target.value);
  if (nextValue === target.value) return;
  const start = target.selectionStart;
  const end = target.selectionEnd;
  target.value = nextValue;
  if (start !== null && end !== null) {
    window.requestAnimationFrame(() => {
      try {
        target.setSelectionRange(start, end);
      } catch {
        // Some input types, such as date, do not support selection ranges.
      }
    });
  }
}

async function printOrderFromForm(order: Order, _knownOrders: Order[]) {
  await printOrderClean(order);
}

function orderPrintDate(order: Order) {
  const date = order.created_at || order.delivery_date;
  if (!date) return "—";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return normalizeDigitsToEnglish(date);
  return formatDateTimeCairo(date);
}

const demoOrders: Order[] = [];

function isoOffset(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function orderForStorage(order: Order): Order {
  return {
    ...order,
    logo_image_url: order.logo_image_url.startsWith("blob:") ? "" : order.logo_image_url,
    work_order_image_url: order.work_order_image_url.startsWith("blob:") ? "" : order.work_order_image_url,
    items: (order.items || []).map((item) => ({
      ...item,
      product_image_url: item.product_image_url.startsWith("blob:") || item.product_image_url.startsWith("data:") ? "" : item.product_image_url,
      logo_url: item.logo_url.startsWith("blob:") || item.logo_url.startsWith("data:") ? "" : item.logo_url,
    })),
  };
}

function productForStorage(product: Product): Product {
  return {
    ...product,
    productImage: "",
    productImageName: "",
    logoImage: "",
    logoImageName: "",
  };
}

function orderToApi(order: Order) {
  const calculated = calculate(order);
  const operationMethods = (calculated.operationMethods || []).map((item) => item.trim()).filter(Boolean);
  return {
    ...(calculated.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(calculated.id) ? { id: calculated.id } : {}),
    source_party: calculated.source_person,
    source_party_id: calculated.source_party_id || undefined,
    customer_name_snapshot: calculated.client_name,
    customer_code_snapshot: calculated.client_code,
    phone_snapshot: calculated.phone,
    delivery_date: calculated.delivery_date || null,
    type: calculated.order_type || "",
    productId: calculated.productId || undefined,
    productName: calculated.productName || "",
    color: calculated.color || "",
    logoName: calculated.logoName || "",
    paymentMethod: calculated.paymentMethod || "cash",
    customPaymentMethod: calculated.customPaymentMethod || "",
    materialsStatus: normalizeMaterialsStatus(calculated.materialsStatus) || "available",
    machineName: calculated.machineName || "",
    worker_name: calculated.worker_name || "",
    sewing_worker: calculated.sewing_worker || "",
    sewing_status: calculated.sewing_status || "",
    printing_worker: calculated.printing_worker || "",
    printing_status: calculated.printing_status || "",
    finishing_worker: calculated.finishing_worker || "",
    operationMethods: operationMethods.length ? operationMethods : ["not_started"],
    quantity: Math.max(1, Number(calculated.quantity || 1)),
    price: calculated.price,
    paid: calculated.paid,
    old_account: calculated.old_balance,
    status: (() => {
      const derived = apiStatusFromOrder(calculated);
      return calculated.apiStatus && derived === calculated.apiStatusDerived ? calculated.apiStatus : derived;
    })(),
    workStage: calculated.workStage,
    notes: calculated.notes,
    message_text: calculated.client_message,
    quality_notes: calculated.quality_notes,
    damaged_pieces: calculated.damaged_pieces,
    production_notes: calculated.production_notes,
    finishing_notes: calculated.finishing_notes,
    details: calculated.details,
    draft: calculated.draft === true,
    operation_attachments: (calculated.operationItems || [])
      .filter((item) => calculated.draft || item.method.trim() || item.logoImage || item.workOrderImage)
      .map((item) => ({
        method: item.method.trim(),
        stitches: item.stitches,
        stitchesRead: item.stitchesRead,
        workOrder: Boolean(item.workOrderImage),
        logo: Boolean(item.logoImage),
        workOrderUrl: item.workOrderImage && !item.workOrderImage.startsWith("data:") ? item.workOrderImage : "",
        logoUrl: item.logoImage && !item.logoImage.startsWith("data:") ? item.logoImage : "",
      })),
  };
}

function customerToApi(customer: Customer) {
  return {
    name: customer.client_name,
    code: customer.client_code,
    phone: customer.phone,
    email: customer.email || "",
    address: customer.address || "",
    source_party: customer.source_person,
    source_party_id: customer.source_party_id || null,
    old_balance: customer.old_balance,
    notes: customer.notes || "",
  };
}

function productToApi(product: Product) {
  const normalized = normalizeProduct(product);
  return {
    productName: normalized.name,
    details: normalized.details,
    logoPlacement: normalized.logoPlacement || "",
    defaultQuantity: normalized.defaultQuantity || 1,
    defaultPrice: normalized.defaultPrice ?? normalized.price ?? null,
    quality: normalized.quality || "",
    unit: normalized.unit?.trim() || undefined,
    status: normalized.status || (normalized.active === false ? "inactive" : "active"),
    productImage: normalized.productImage || "",
    logoImage: normalized.logoImage || "",
  };
}

function useOrders(session: Session | null) {
  const refreshGeneration=useRef(0);
  const [orders, setLocalOrders] = useState<Order[]>(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      const parsed = stored ? JSON.parse(stored) as Order[] : demoOrders;
      return parsed.map((order) => calculate(orderForStorage(order)));
    } catch {
      localStorage.removeItem(storageKey);
      return demoOrders;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(orders.map(orderForStorage).slice(0, 300)));
    } catch {
      try {
        localStorage.setItem(storageKey, JSON.stringify(orders.map(orderForStorage).slice(0, 100)));
      } catch {
        try {
          localStorage.removeItem(storageKey);
        } catch {
          // Storage unavailable.
        }
      }
    }
  }, [orders]);

  async function refreshOrders() {
    if (!session) return;
    if (limitedToSectionsOnly(session)) return;
    const request=++refreshGeneration.current;
    try {
      const result = await backendJson<{ orders: Record<string, unknown>[] }>("/api/orders");
      if(request===refreshGeneration.current) setLocalOrders(result.orders.map(orderFromApi));
    } catch (error) {
      console.warn("[Zunion] Shared orders fetch failed; keeping local cache.", error);
    }
  }

  const migratedRef = useRef(false);

  useEffect(() => {
    if (!session || migratedRef.current) return;
    migratedRef.current = true;
    let localOrders: Order[] = [];
    try {
      localOrders = JSON.parse(localStorage.getItem(storageKey) || "[]") as Order[];
    } catch {
      // Corrupt legacy cache; nothing to migrate.
    }
    const needsMigration = localOrders.filter((order) =>
      (order.operationItems || []).some((item) => item.logoImage.startsWith("data:") || item.workOrderImage.startsWith("data:"))
    );
    if (!needsMigration.length) return;
    (async () => {
      for (const order of needsMigration) {
        try {
          // A browser cache must never recreate an order deleted from the server.
          await backendJson(`/api/orders/${encodeURIComponent(order.id)}`);
          const migratedItems = await Promise.all((order.operationItems || []).map(async (item) => {
            const next = { ...item };
            if (next.logoImage.startsWith("data:")) {
              const form = new FormData();
              form.append("file", new File([dataUrlToBlob(next.logoImage)], next.logoFileName || "logo.jpg", { type: "image/jpeg" }));
              const result = await backendJson<{ url: string }>("/api/uploads", { method: "POST", body: form });
              next.logoImage = result.url;
              next.logoImageSource = "upload";
            }
            if (next.workOrderImage.startsWith("data:")) {
              const form = new FormData();
              form.append("file", new File([dataUrlToBlob(next.workOrderImage)], next.workOrderFileName || "work-order.jpg", { type: "image/jpeg" }));
              const result = await backendJson<{ url: string }>("/api/uploads", { method: "POST", body: form });
              next.workOrderImage = result.url;
              next.workOrderImageSource = "upload";
            }
            return next;
          }));
          const uploaded = { ...order, operationItems: migratedItems };
          const body = JSON.stringify(orderToApi(uploaded));
          await backendJson(`/api/orders/${encodeURIComponent(order.id)}`, { method: "PUT", body });
        } catch (error) {
          console.warn("[Zunion] Legacy photo migration failed for order", order.id, error);
        }
      }
      void refreshOrders();
    })();
  }, [session?.username, session?.email]);

  useEffect(() => {
    if (!session) return;
    refreshOrders();
    const stopPolling = pollWhileVisible(refreshOrders, 60_000);
    const unsubscribe = subscribeProductionChanges(() => { void refreshOrders(); });
    return () => { stopPolling(); unsubscribe(); };
  }, [session?.username, session?.email]);

  const setOrders: React.Dispatch<React.SetStateAction<Order[]>> = (action) => {
    setLocalOrders((current) => {
      const previous = current;
      const next = typeof action === "function" ? (action as (value: Order[]) => Order[])(current) : action;
      if (session) {
        void syncOrders(previous, next).then(refreshOrders).catch((error) => { console.warn("[Zunion] Shared orders sync failed.", error); showToast("تعذر حفظ الأوردر على الخادم. أعد المحاولة", "error"); });
      }
      return next;
    });
  };

  // For changes the caller has already persisted with its own request (persistOrder,
  // DELETE). Going through setOrders would replay them: a second POST for every new
  // order and a second PUT for every edit.
  const setOrdersLocal: React.Dispatch<React.SetStateAction<Order[]>> = (action) => {
    setLocalOrders(action);
  };

  return { orders, setOrders, setOrdersLocal, refreshOrders };
}

async function syncOrders(previous: Order[], next: Order[]) {
  const previousIds = new Set(previous.map((order) => order.id));
  const nextIds = new Set(next.map((order) => order.id));
  const removed = previous.filter((order) => !nextIds.has(order.id));
  const changed = next.filter((order) => {
    const old = previous.find((item) => item.id === order.id);
    return !old || JSON.stringify(orderForStorage(old)) !== JSON.stringify(orderForStorage(order));
  });
  await Promise.all(removed.map((order) => backendJson(`/api/orders/${encodeURIComponent(order.id)}`, { method: "DELETE" }).catch((error) => console.warn("[Zunion] Order delete sync failed.", order.id, error))));
  await Promise.all(changed.map(async (order) => {
    const body = JSON.stringify(orderToApi(order));
    if (previousIds.has(order.id)) {
      try {
        await backendJson(`/api/orders/${encodeURIComponent(order.id)}`, { method: "PUT", body });
        return;
      } catch (error) {
        console.warn("[Zunion] Order update failed; trying create.", error);
      }
    }
    await backendJson("/api/orders", { method: "POST", body });
  }));
}

function useStoredList<T>(key: string, fallback: T[]) {
  const [items, setItems] = useState<T[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) || "null") as T[] || fallback;
    } catch {
      localStorage.removeItem(key);
      return fallback;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(items.slice(0, 300)));
    } catch {
      try {
        localStorage.removeItem(key);
      } catch {
        // Storage unavailable.
      }
    }
  }, [items, key]);
  return { items, setItems };
}

function useCustomers(session: Session | null) {
  const fallback = useStoredList<Customer>(customersKey, []);
  const [customers, setLocalCustomers] = useState<Customer[]>(fallback.items);

  useEffect(() => {
    setLocalCustomers(fallback.items);
  }, []);

  async function refreshCustomers() {
    if (!session) return;
    if (limitedToSectionsOnly(session)) return;
    try {
      const result = await backendJson<{ customers: Record<string, unknown>[] }>("/api/customers");
      setLocalCustomers(result.customers.map(customerFromApi));
    } catch (error) {
      console.warn("[Zunion] Shared customers fetch failed; keeping local cache.", error);
    }
  }

  useEffect(() => {
    if (!session) return;
    refreshCustomers();
    return pollWhileVisible(refreshCustomers, 5 * 60_000);
  }, [session?.username, session?.email]);

  const setCustomers: React.Dispatch<React.SetStateAction<Customer[]>> = (action) => {
    setLocalCustomers((current) => {
      const previous = current;
      const next = typeof action === "function" ? (action as (value: Customer[]) => Customer[])(current) : action;
      fallback.setItems(next);
      if (session) {
        void syncCustomers(previous, next).then(refreshCustomers).catch((error) => { console.warn("[Zunion] Shared customers sync failed.", error); showToast("تعذر حفظ العميل على الخادم. أعد المحاولة", "error"); });
      }
      return next;
    });
  };

  return { items: customers, setItems: setCustomers, refresh: refreshCustomers };
}

async function syncCustomers(previous: Customer[], next: Customer[]) {
  const previousIds = new Set(previous.map((customer) => customer.id));
  const nextIds = new Set(next.map((customer) => customer.id));
  const removed = previous.filter((customer) => !nextIds.has(customer.id));
  const changed = next.filter((customer) => {
    const old = previous.find((item) => item.id === customer.id);
    return !old || JSON.stringify(old) !== JSON.stringify(customer);
  });
  await Promise.all(removed.map((customer) => backendJson(`/api/customers/${encodeURIComponent(customer.id)}`, { method: "DELETE" }).catch(() => undefined)));
  await Promise.all(changed.map(async (customer) => {
    const body = JSON.stringify(customerToApi(customer));
    if (previousIds.has(customer.id)) {
      try {
        await backendJson(`/api/customers/${encodeURIComponent(customer.id)}`, { method: "PUT", body });
        return;
      } catch (error) {
        console.warn("[Zunion] Customer update failed; trying create.", error);
      }
    }
    await backendJson("/api/customers", { method: "POST", body });
  }));
}

function useProducts(session: Session | null) {
  const fallback = useStoredList<Product>(productsKey, []);
  const [products, setLocalProducts] = useState<Product[]>(fallback.items);

  useEffect(() => {
    setLocalProducts(fallback.items);
  }, []);

  async function refreshProducts() {
    if (!session) return;
    if (limitedToSectionsOnly(session) && !hasPermission(session, "stock.view")) return;
    try {
      const result = await backendJson<{ products: Record<string, unknown>[] }>("/api/products");
      setLocalProducts(result.products.map(productFromApi));
    } catch (error) {
      console.warn("[Zunion] Shared products fetch failed; keeping local cache.", error);
    }
  }

  useEffect(() => {
    if (!session) return;
    refreshProducts();
    return pollWhileVisible(refreshProducts, 5 * 60_000);
  }, [session?.username, session?.email]);

  const setProducts: React.Dispatch<React.SetStateAction<Product[]>> = (action) => {
    setLocalProducts((current) => {
      const previous = current;
      const next = typeof action === "function" ? (action as (value: Product[]) => Product[])(current) : action;
      fallback.setItems(next.map(productForStorage));
      if (session) {
        void syncProducts(previous, next).then(refreshProducts).catch((error) => { console.warn("[Zunion] Shared products sync failed.", error); showToast("تعذر حفظ المنتج على الخادم. أعد المحاولة", "error"); });
      }
      return next;
    });
  };

  return { items: products, setItems: setProducts };
}

async function syncProducts(previous: Product[], next: Product[]) {
  const previousIds = new Set(previous.map((product) => product.id));
  const nextIds = new Set(next.map((product) => product.id));
  const removed = previous.filter((product) => !nextIds.has(product.id));
  const changed = next.filter((product) => {
    const old = previous.find((item) => item.id === product.id);
    return !old || JSON.stringify(normalizeProduct(old)) !== JSON.stringify(normalizeProduct(product));
  });
  await Promise.all(removed.map((product) => backendJson(`/api/products/${encodeURIComponent(product.id)}`, { method: "DELETE" }).catch(() => undefined)));
  await Promise.all(changed.map(async (product) => {
    const body = JSON.stringify(productToApi(product));
    if (previousIds.has(product.id)) {
      try {
        await backendJson(`/api/products/${encodeURIComponent(product.id)}`, { method: "PUT", body });
        return;
      } catch (error) {
        console.warn("[Zunion] Product update failed; trying create.", error);
      }
    }
    await backendJson("/api/products", { method: "POST", body });
  }));
}

function useMachines(session: Session | null) {
  const [machines, setMachines] = useState<MachineRecord[]>([]);

  const refreshMachines = useCallback(() => {
    if (!session) return;
    backendJson<{ machines: Array<Record<string, unknown>> }>("/api/machines")
      .then((data) => setMachines(data.machines.map((row) => ({
        id: String(row.id ?? ""),
        name: String(row.name ?? ""),
        position: Number(row.position ?? 0),
        active: Boolean(row.active),
      }))))
      .catch(() => undefined);
  }, [session?.username, session?.email]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    backendJson<{ machines: Array<Record<string, unknown>> }>("/api/machines")
      .then((data) => {
        if (!active) return;
        setMachines(data.machines.map((row) => ({
          id: String(row.id ?? ""),
          name: String(row.name ?? ""),
          position: Number(row.position ?? 0),
          active: Boolean(row.active),
        })));
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [session?.username, session?.email]);

  useEffect(()=>{if(!session)return;const unsubscribe=subscribeProductionChanges(()=>refreshMachines());const stopPolling=pollWhileVisible(refreshMachines,5*60_000);return()=>{unsubscribe();stopPolling();};},[session?.username,refreshMachines]);
  return { machines, setMachines, refreshMachines };
}

function useParties(session: Session | null) {
  const remote = useServerAuth || !isLocalHost;
  const [parties, setParties] = useState<Party[]>([]);
  const partiesRef = useRef<Party[]>([]);
  useEffect(() => { partiesRef.current = parties; }, [parties]);

  const persistLocal = useCallback((list: Party[]) => {
    try { localStorage.setItem(partiesKey, JSON.stringify(list)); } catch { /* storage unavailable */ }
  }, []);

  const refreshParties = useCallback(() => {
    if (remote) {
      if (!session) return;
      backendJson<{ parties: Array<Record<string, unknown>> }>("/api/parties")
        .then((data) => setParties((data.parties ?? []).map((row, index) => normalizeParty(row, index))))
        .catch(() => undefined);
      return;
    }
    try {
      const stored = localStorage.getItem(partiesKey);
      const parsed = stored ? (JSON.parse(stored) as Party[]) : null;
      setParties(Array.isArray(parsed) ? parsed : defaultParties);
    } catch {
      setParties(defaultParties);
    }
  }, [remote, session?.username, session?.email]);

  useEffect(() => { refreshParties(); }, [refreshParties]);

  const createParty = useCallback(async (name: string) => {
    if (remote) {
      await backendJson("/api/parties", { method: "POST", body: JSON.stringify({ name }) });
      refreshParties();
      return;
    }
    const list = [...partiesRef.current, { id: createId(), name, position: partiesRef.current.length + 1, active: true }];
    setParties(list);
    persistLocal(list);
  }, [remote, refreshParties, persistLocal]);

  const updateParty = useCallback(async (id: string, changes: { name?: string; active?: boolean }) => {
    if (remote) {
      await backendJson(`/api/parties/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(changes) });
      refreshParties();
      return;
    }
    const list = partiesRef.current.map((party) => (party.id === id ? { ...party, ...changes } : party));
    setParties(list);
    persistLocal(list);
  }, [remote, refreshParties, persistLocal]);

  return { parties, setParties, refreshParties, createParty, updateParty };
}

function buildAlerts(orders: Order[], includeFinancial = true): Alert[] {
  return orders.flatMap((order) => {
    const alerts: Alert[] = [];
    const diff = daysUntil(order.delivery_date);
    if (diff < 0 && order.order_status !== "تم التسليم") alerts.push({ label: "متأخر", order, tone: "late" });
    if (diff === 0 && order.order_status !== "تم التسليم") alerts.push({ label: "تسليم اليوم", order });
    if (diff === 1 && order.order_status !== "تم التسليم") alerts.push({ label: "تسليم غدا", order });
    if (includeFinancial && order.remaining > 0) alerts.push({ label: "يوجد باقي حساب", order });
    if (Date.now() - new Date(order.updated_at || order.created_at || Date.now()).getTime() > 3 * 86400000 && order.order_status !== "تم التسليم") alerts.push({ label: "متوقف في نفس المرحلة", order, tone: "late" });
    return alerts;
  });
}

function statusClass(status: OrderStatus) {
  return {
    "جديد": "badge badge-blue",
    "في التشغيل": "badge badge-amber",
    "في التشطيب": "badge badge-violet",
    "جاهز": "badge badge-green",
    "تم التسليم": "badge badge-gray",
    "مشكلة جودة": "badge badge-red",
    "متأخر": "badge badge-red",
  }[status];
}

function canEditOrder(role: Role, order?: Order) {
  if (role === "Master") return true;
  if (role === "Operator") return !order || ["new", "operation"].includes(order.workStage);
  if (role === "Supervisor") return Boolean(order && order.workStage === "operation");
  if (role === "Finishing") return Boolean(order && ["finishing", "completed"].includes(order.workStage));
  if (role === "Helper") return !order || ["new", "operation"].includes(order.workStage);
  return false;
}

function canDeleteOrder(role: Role) {
  return role === "Master";
}

function orderPieces(order: DbOrder) {
  return order.pieces_count ?? order.quantity ?? 0;
}

function OrderHistoryDialog({ order, onClose }: { order: Order; onClose: () => void }) {
  const [history, setHistory] = useState<OrderHistory | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    backendJson<OrderHistory>(`/api/orders/${encodeURIComponent(order.id)}/history`)
      .then((data) => { if (active) setHistory(data); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "تعذر تحميل سجل التعديلات"); });
    return () => { active = false; };
  }, [order.id]);
  return (
    <DraggableDialog
      dialogClassName="party-modal order-history-modal"
      headClassName="party-modal-head"
      closeClassName="party-modal-close"
      ariaLabel={`سجل تعديلات الأوردر ${order.order_number}`}
      onClose={onClose}
      title={<h2>سجل تعديلات الأوردر #{order.order_number}</h2>}
    >
      <div className="order-history-body">
        {error && <p className="tab-confirm-error">{error}</p>}
        {!history && !error && <div className="attachment-loading"><Loader2 size={16} className="spin" /><span>جارٍ التحميل…</span></div>}
        {history && (
          <>
            <p className="order-history-created">أنشأه <strong>{orderCreatedBy({creator_name:history.creator_name})}</strong> في {formatDateTimeCairo(history.created_at)}</p>
            {history.edits.length === 0 ? (
              <p className="muted">لا توجد تعديلات مسجلة على هذا الأوردر.</p>
            ) : (
              <ol className="order-history-list">
                {history.edits.map((edit) => (
                  <li key={edit.id}>
                    <div className="order-history-meta"><strong>{edit.editor_name || "مستخدم غير معروف"}</strong><span>{formatDateTimeCairo(edit.created_at)}</span></div>
                    <ul>
                      {edit.changes.map((change) => (
                        <li key={change.field}><span className="order-history-field">{change.field === "operation_attachments" ? "أمر الشغل / شكل توضيحي" : change.label}:</span> <span className="order-history-from">{historyValueText(change.field, change.from)}</span> ← <span className="order-history-to">{historyValueText(change.field, change.to)}</span></li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </div>
    </DraggableDialog>
  );
}

/** Floating, non-modal viewer for an order's QR code (matches other floating windows). */
function OrderQrDialog({ order, onClose }: { order: Order; onClose: () => void }) {
  const url = orderQrUrl(order);
  return (
    <DraggableDialog
      dialogClassName="party-modal order-qr-modal"
      headClassName="party-modal-head"
      closeClassName="party-modal-close"
      ariaLabel={`QR code للأوردر ${order.order_number}`}
      onClose={onClose}
      title={<h2>QR Code · أوردر #{order.order_number}</h2>}
    >
      <div className="order-qr-body">
        {url ? <QrImage text={url} size={240} className="order-qr-image" /> : <p className="muted">تعذر توليد رمز QR لهذا الأوردر.</p>}
        <p className="order-qr-number">أوردر رقم <strong>{order.order_number || "—"}</strong></p>
        {url && <button type="button" className="orders-qr-btn" onClick={() => { void downloadOrderQr(order); }}><Download size={14} /> تحميل PNG</button>}
      </div>
    </DraggableDialog>
  );
}

/**
 * The QR-code and modification-history sections shown inside the order-details
 * view (relocated out of the متابعة أوردرات table). Read-only; the QR links to the
 * public no-sign-in order page, and the history reuses the recorded audit edits.
 */
function OrderDetailsExtras({ order }: { order: Order }) {
  const qr = orderQrUrl(order);
  const [history, setHistory] = useState<OrderHistory | null>(null);
  const [histError, setHistError] = useState("");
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
  const editCount = history ? history.edits.length : (order.edit_count ?? 0);
  const lastEdit = history?.edits[0];
  const lastEditor = lastEdit?.editor_name || order.last_editor_name || "—";
  const lastEditAt = lastEdit?.created_at || order.last_edited_at || "";
  return (
    <div className="od-extras">
      <section className="od-extra-section">
        <h3 className="od-extra-title"><QrCode size={16} /> QR Code</h3>
        <div className="od-qr-block">
          {qr ? <QrImage text={qr} size={160} className="od-qr-img" /> : <p className="muted">يتوفر رمز QR بعد حفظ الأوردر.</p>}
          {qr && (
            <div className="od-qr-actions">
              <button type="button" className="primary-btn compact" onClick={() => window.open(qr, "_blank", "noopener")}><Eye size={14} /> عرض</button>
              <button type="button" className="primary-btn compact" onClick={() => void downloadOrderQr(order)}><Download size={14} /> تحميل</button>
            </div>
          )}
          <p className="muted od-qr-hint">يفتح بيانات الأوردر للاطلاع فقط بدون تسجيل دخول، وبدون أسعار أو بيانات مالية.</p>
        </div>
      </section>
      <section className="od-extra-section">
        <h3 className="od-extra-title"><History size={16} /> سجل التعديلات</h3>
        <div className="od-hist-summary">
          <span>عدد مرات التعديل: <strong>{formatNumber(editCount)}</strong></span>
          <span>آخر تعديل بواسطة: <strong>{lastEditor}</strong></span>
          <span>تاريخ ووقت آخر تعديل: <strong>{lastEditAt ? formatDateTimeCairo(lastEditAt) : "—"}</strong></span>
        </div>
        {histError && <p className="tab-confirm-error">{histError}</p>}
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
        ) : history ? (
          <p className="muted">لا توجد تعديلات مسجلة على هذا الأوردر.</p>
        ) : !histError ? (
          <p className="muted"><Loader2 size={14} className="spin" /> جارٍ التحميل…</p>
        ) : null}
      </section>
    </div>
  );
}

function ordersListPrintRow(order: OrdersListRecord) {
  return [
    orderCreatedBy(order),
    formatDateArabic(String(order.delivery_date || "")),
    orderDisplayNumber(order),
    orderDisplayClient(order),
    orderDisplayType(order),
    orderDisplayLogo(order),
    orderDisplayQuantity(order),
    normalizedOperationStatus(order.operation_status),
    normalizedFinishingStatus(order.finishing_status),
    orderReadyStatus(order),
  ];
}

function LegacyDashboardAlerts({ orders, setView }: { orders: Order[]; setView: (view: View) => void }) {
  const alerts = buildAlerts(orders);
  return (
    <section className="panel">
        <div className="panel-head">
          <h2>تنبيهات التسليم</h2>
          <button className="ghost-btn compact" onClick={() => setView("alerts")}>عرض الكل</button>
        </div>
        <div className="alerts-list">
          {alerts.length === 0 && <p className="muted">لا توجد تنبيهات حالية.</p>}
          {alerts.slice(0, 8).map((alert, index) => <AlertItem key={`${alert.order.id}-${index}`} alert={alert} />)}
        </div>
      </section>
  );
}

function AlertItem({ alert }: { alert: Alert }) {
  const { order } = alert;
  return (
    <div className={`alert-item ${alert.tone === "late" ? "late" : ""}`}>
      <strong>{alert.label}</strong>
      <span>#{order.order_number} - {order.client_name}</span>
      <small>{order.delivery_date}</small>
    </div>
  );
}

function workerRowFromDb(row: DbOrder, machine = ""): WorkerSpreadRow {
  const status = String(row.status ?? "").trim();
  const stage = String(row.work_stage ?? row.workStage ?? "").trim();
  return {
    id: String(row.id ?? ""),
    orderNumber: valueText(row.order_number),
    deliveryDate: formatDisplayDate(row.delivery_date),
    addedBy: orderCreatedBy(row as OrdersListRecord),
    client: orderClientName(row),
    party: orderParty(row) === "-" ? "" : orderParty(row),
    type: String(row.product_name_snapshot ?? row.order_type ?? row.service_type ?? ""),
    color: String((row as Record<string, unknown>).color ?? ""),
    logo: String(row.logo_name || (row.logo_place ?? row.logo_status ?? "")),
    quantity: Number(orderPieces(row) || 0),
    machine: machine || String(row.machine_name ?? ""),
    worker: String(row.worker_name ?? ""),
    started: status === "WORKER_STARTED" || status === "WORKER_DONE",
    problem: valueText(row.production_notes ?? row.quality_notes, ""),
    finished: stage === "finishing" || status === "WORKER_DONE",
  };
}

function sewingRowFromOrder(order: Order): SewingRow {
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
    sewingWorker: order.sewing_worker || "",
    problem: order.production_notes || order.notes || "",
    done: String(order.sewing_status ?? "").trim() === "done",
  };
}

function printingRowFromOrder(order: Order): PrintingRow {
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
    printingWorker: order.printing_worker || "",
    problem: order.production_notes || order.notes || "",
    done: String(order.printing_status ?? "").trim() === "done",
  };
}

function FinancePage({ session }: { session: Session }) {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [account, setAccount] = useState("");
  const [data, setData] = useState<{ incomeTotal: number; expenseTotal: number; netTotal: number; transactions: DbTransaction[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [year, selectedMonth] = month.split("-").map(Number);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getMonthlyFinancialStats(selectedMonth, year, account)
      .then((stats) => { if (active) setData(stats); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "تعذر تحميل البيانات."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [account, selectedMonth, year]);

  if (loading) return <LoadingPanel />;
  if (error || !data) return <ErrorPanel message={error || "تعذر تحميل البيانات."} />;

  return (
    <div className="stack finance-screen">
      <section className="panel">
        <div className="panel-head"><h2>مصروفات وإيرادات</h2><input type="month" value={month} onChange={(event) => { setMonth(event.target.value); addAudit(session, "MONTH_OPENED", "monthly_periods", event.target.value); }} /></div>
        <div className="stats-grid"><StatCard title="الإيرادات" value={formatMoney(data.incomeTotal)} /><StatCard title="الصافي" value={formatMoney(data.netTotal)} /><StatCard title="المصروفات" value={formatMoney(data.expenseTotal)} tone="danger" /></div>
      </section>
      <section className="panel account-buttons">
        {["سامح", "احمد", "شيكات", "بنك"].map((name) => <button key={name} className={account === name ? "primary-btn" : "ghost-btn"} onClick={() => setAccount(account === name ? "" : name)}>{name}</button>)}
      </section>
      <section className="table-wrap accounts-table"><table><thead><tr>{["التاريخ", "نوع المصروف", "البيان", "المبلغ", "الحساب / الوجهة", "التاريخ"].map((head, index) => <th key={`${head}-${index}`}>{head}</th>)}</tr></thead><tbody>
        {data.transactions.length === 0 && <EmptyRow colSpan={6} />}
        {data.transactions.map((record) => <tr key={record.id}><td>{formatDateArabic(record.date)}</td><td>{record.transaction_type || record.kind || "-"}</td><td>{record.description || "-"}</td><td>{formatMoney(record.amount ?? record.value ?? record.total)}</td><td>{record.account_destination || "-"}</td><td>{formatDateArabic(record.created_at)}</td></tr>)}
      </tbody></table></section>
    </div>
  );
}

class AppErrorBoundary extends Component<{ children: ReactNode }, { message: string }> {
  state = { message: "" };

  static getDerivedStateFromError(error: unknown) {
    return { message: error instanceof Error ? error.message : "حدث خطأ غير متوقع." };
  }

  render() {
    if (this.state.message) {
      return (
        <main className="error-page" dir="rtl">
          <BrandLogo className="login-logo" />
          <section className="panel error-card">
            <h1>حدث خطأ في الصفحة</h1>
            <p>{this.state.message}</p>
            <button className="primary-btn" onClick={() => window.location.reload()}>إعادة تحميل النظام</button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

function AddProductPage({ products, setProducts, session }: { products: Product[]; setProducts: React.Dispatch<React.SetStateAction<Product[]>>; session: Session }) {
  const [name, setName] = useState("");
  const [details, setDetails] = useState("");

  function save(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    const product: Product = { id: createId(), name: name.trim(), details, active: true, created_at: new Date().toISOString() };
    setProducts((current) => [product, ...current]);
    addAudit(session, "PRODUCT_CREATED", "products", product.id, undefined, product);
    setName("");
    setDetails("");
  }

  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-head"><h2>إضافة منتج</h2></div>
        <form className="order-form compact-form" onSubmit={save}>
          <label>اسم المنتج<input value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label>الوصف<input value={details} onChange={(event) => setDetails(event.target.value)} /></label>
          <button className="primary-btn" type="submit">حفظ المنتج</button>
        </form>
      </section>
    </div>
  );
}

function UnderConstructionPanel({ title }: { title: string }) {
  return (
    <section className="panel">
      <div className="panel-head"><h2>{title}</h2></div>
      <p className="muted">هذه الصفحة غير متاحة بعد.</p>
    </section>
  );
}

type ShellTab = { id: string; view: View; recordId?: string; label: string };

const TAB_META: Record<View, { label: string; icon: LucideIcon }> = {
  dashboard: { label: "نظرة عامة", icon: LayoutDashboard },
  orders: { label: "متابعة أوردرات", icon: ClipboardList },
  new: { label: "أوردر جديد", icon: FilePlus },
  editOrder: { label: "تفاصيل أوردر", icon: ClipboardList },
  drafts: { label: "حفظ مؤقت", icon: Clock },
  draftEdit: { label: "استكمال مسودة", icon: Clock },
  addCustomer: { label: "إضافة عميل", icon: UserPlus },
  addProduct: { label: "إضافة منتج", icon: PackagePlus },
  products: { label: "المنتجات", icon: ShoppingBag },
  search: { label: "بحث", icon: Search },
  worker: { label: "تشغيل تطريز", icon: Cog },
  machineDist: { label: "توزيع المكن", icon: LayoutGrid },
  finish: { label: "التشطيب", icon: Wrench },
  print: { label: "طباعه", icon: Printer },
  sewing: { label: "خياطه", icon: Scissors },
  archive: { label: "أرشيف", icon: Archive },
  customers: { label: "حسابات العملاء", icon: Users },
  customerAccounts: { label: "كشف العملاء", icon: Users },
  customerLedger: { label: "حساب العميل", icon: Landmark },
  finance: { label: "مصروفات وإيرادات", icon: WalletCards },
  reports: { label: "التقارير", icon: BarChart3 },
  audit: { label: "سجل العمليات", icon: History },
  import: { label: "استيراد وتصدير", icon: FileText },
  attendance: { label: "الحضور والانصراف", icon: CalendarClock },
  alerts: { label: "تنبيهات التسليم", icon: Bell },
  settings: { label: "الإعدادات", icon: Settings },
  purchases: { label: "قسم مشتريات", icon: ShoppingBag },
  stock: { label: "المخزون والطلبات", icon: PackagePlus },
  menu: { label: "القائمة", icon: LayoutGrid },
  image: { label: "عرض الصورة", icon: Image },
};

// "image" is deliberately not in knownViews: its source lives only in memory, so a
// reload with #image/... falls back to the dashboard instead of an empty viewer.
const RECORD_VIEWS: View[] = ["editOrder", "draftEdit", "image", "menu", "customerLedger"];

function tabIdFor(view: View, recordId?: string) {
  return recordId ? `${view}:${recordId}` : view;
}

function makeShellTab(view: View, recordId?: string, label?: string): ShellTab {
  const scopedRecord = RECORD_VIEWS.includes(view) ? recordId : undefined;
  return { id: tabIdFor(view, recordId), view, recordId: scopedRecord, label: label ?? TAB_META[view].label };
}

function parseHash(): { view: View; recordId?: string } {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const [head, ...rest] = raw.split("/");
  const view = knownViews.includes(head as View) ? (head as View) : "dashboard";
  const recordId = rest.length ? decodeURIComponent(rest.join("/")) : undefined;
  return { view, recordId: RECORD_VIEWS.includes(view) ? recordId : undefined };
}

function encodeTabHash(tab: { view: View; recordId?: string }) {
  return tab.recordId ? `#${tab.view}/${encodeURIComponent(tab.recordId)}` : `#${tab.view}`;
}

function ZunionApp() {
  const [session, setSession] = useState<Session | null>(() => { if(localStorage.getItem(logoutKey)&&!localStorage.getItem(sessionKey))clearAuthCaches(useServerAuth); return loadSession(); });
  const logoutPending = useRef(false);
  const authGeneration = useRef(0);
  const authAbort = useRef<AbortController | null>(null);
  const [logoutBusy,setLogoutBusy] = useState(false);
  const [logoutError,setLogoutError] = useState("");
  const [sessionReady, setSessionReady] = useState(!useServerAuth);
  const [tabs, setTabs] = useState<ShellTab[]>([]);
  const [activeTabId, setActiveTabId] = useState("");
  const [dirtyMap, setDirtyMap] = useState<Record<string, boolean>>({});
  const [closeBusy, setCloseBusy] = useState(false);
  const [closeError, setCloseError] = useState("");
  const tabControllers = useRef(new Map<string, { saveForClose: () => Promise<boolean> }>());
  const scrollPositions = useRef<Record<string, number>>({});
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0] ?? null;
  const view: View = activeTab ? activeTab.view : "dashboard";
  const anyDirty = Object.keys(dirtyMap).some((key) => dirtyMap[key]);
  const [drawerOpen, setDrawerOpen] = useState(() => window.innerWidth > 1024);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationFeed, setNotificationFeed] = useState<NotificationFeed>({ notifications: [], unreadCount: 0 });
  const [notificationError, setNotificationError] = useState("");
  const notificationRef = useRef<HTMLDivElement>(null);
  const notificationOwnerRef = useRef(session?.username || session?.email);
  notificationOwnerRef.current = session?.username || session?.email;
  async function refreshNotifications() {
    const owner = notificationOwnerRef.current;
    try {
      const feed = await backendJson<NotificationFeed>("/api/notifications");
      if (notificationOwnerRef.current !== owner) return;
      setNotificationFeed(feed);
      setNotificationError("");
    } catch {
      if (notificationOwnerRef.current !== owner) return;
      setNotificationError("تعذر تحميل الإشعارات. حاول مرة أخرى.");
    }
  }
  useEffect(() => {
    setNotificationFeed({ notifications: [], unreadCount: 0 });
    setNotificationsOpen(false);
    if (!session) return;
    void refreshNotifications();
    return pollWhileVisible(refreshNotifications, 3 * 60_000);
  }, [session?.username, session?.email]);
  useEffect(() => {
    if (!notificationsOpen) return;
    const close = (event: PointerEvent) => { if (!notificationRef.current?.contains(event.target as Node)) setNotificationsOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [notificationsOpen]);
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const [sentNotice, setSentNotice] = useState("");
  const [searchGoOrderId, setSearchGoOrderId] = useState<string | null>(null);
  const [workerGoOrderId, setWorkerGoOrderId] = useState<string | null>(null);
  const [sewingGoOrderId, setSewingGoOrderId] = useState<string | null>(null);
  const [printingGoOrderId, setPrintingGoOrderId] = useState<string | null>(null);
  const [customerDrawer, setCustomerDrawer] = useState<{ code: string; name: string } | null>(null);
  const [orderDrawerOrderNumber, setOrderDrawerOrderNumber] = useState<string | null>(null);
  const [finishGoOrderId, setFinishGoOrderId] = useState<string | null>(null);
  const [productDrawer, setProductDrawer] = useState<Product | null>(null);
  const [userDrawer, setUserDrawer] = useState<SearchableUser | null>(null);
  const { orders, setOrders, setOrdersLocal, refreshOrders } = useOrders(session);
  const orderDrawerOrder = useMemo(() => orderDrawerOrderNumber ? orders.find((o) => o.order_number === orderDrawerOrderNumber) || null : null, [orderDrawerOrderNumber, orders]);
  useEffect(() => {
    if (!sentNotice) return;
    const timer = setTimeout(() => setSentNotice(""), 8000);
    return () => clearTimeout(timer);
  }, [sentNotice]);
  const { items: customers, setItems: setCustomers, refresh: refreshCustomers } = useCustomers(session);
  const { items: financeRecords, setItems: setFinanceRecords } = useStoredList<FinanceRecord>(financeKey, []);
  const { items: products, setItems: setProducts } = useProducts(session);
  const { machines, refreshMachines } = useMachines(session);
  const { parties, createParty, updateParty } = useParties(session);

  const handleCreateParty = useCallback(async (name: string) => {
    await createParty(name);
  }, [createParty]);

  const handleUpdateParty = useCallback(async (id: string, changes: { name?: string; active?: boolean }) => {
    const currentParty = parties.find((item) => item.id === id);
    const oldName = currentParty?.name ?? "";
    await updateParty(id, changes);
    if (changes.name && oldName) {
      const nextName = changes.name.trim();
      if (nextName.toLowerCase() !== oldName.trim().toLowerCase()) {
        setOrders((list) => list.map((order) => order.source_person && order.source_person.trim().toLowerCase() === oldName.trim().toLowerCase() ? { ...order, source_person: nextName } : order));
        setCustomers((list) => list.map((customer) => customer.source_person && customer.source_person.trim().toLowerCase() === oldName.trim().toLowerCase() ? { ...customer, source_person: nextName } : customer));
      }
    }
  }, [parties, updateParty, setOrders, setCustomers]);


  useEffect(() => {
    if (!useServerAuth) return;
    let cancelled = false;
    let inFlight = false;
    let verified = false;
    const refresh = async () => {
      if (inFlight || logoutPending.current) return;
      if(localStorage.getItem(logoutKey)&&!localStorage.getItem(sessionKey)){setSession(null);setSessionReady(true);return;}
      const generation=authGeneration.current;
      const controller=new AbortController();authAbort.current=controller;
      inFlight = true;
      try {
        const response = await fetch("/api/auth/me", { credentials: "include", cache: "no-store", signal:controller.signal });
        if (cancelled || logoutPending.current || generation!==authGeneration.current) return;
        if (response.status === 401) { localStorage.removeItem(sessionKey); setSession(null); return; }
        if (!response.ok) throw new Error("Session refresh failed");
        const payload = await response.json();
        if (cancelled || logoutPending.current || generation!==authGeneration.current) return;
        if (!payload?.session?.email || !payload?.session?.role || !Array.isArray(payload.session.permissions)) throw new Error("Effective permissions unavailable");
        const nextSession = payload.session as Session;
        verified = true;
        localStorage.setItem(sessionKey, JSON.stringify(nextSession));
        setSession(current => JSON.stringify(current) === JSON.stringify(nextSession) ? current : nextSession);
      } catch {
        // Never display a cached role's navigation before server verification.
        if (!cancelled && !logoutPending.current && !verified && generation===authGeneration.current) setSession(null);
      } finally { inFlight = false; if (!cancelled) setSessionReady(true); }
    };
    void refresh();
    // The server re-authorizes every API request. This poll only keeps the menu in
    // step, so it can be slow as long as a 401/403 elsewhere re-checks at once.
    const stopPolling = pollWhileVisible(refresh, 5 * 60_000);
    let lastRejection = 0;
    const rejected = () => { if (Date.now() - lastRejection > 60_000) { lastRejection = Date.now(); void refresh(); } };
    window.addEventListener(authRejectedEvent, rejected);
    return () => { cancelled = true; authAbort.current?.abort(); stopPolling(); window.removeEventListener(authRejectedEvent, rejected); };
  }, [session?.username, session?.email]);

  useEffect(()=>{
    const receive=(event:StorageEvent)=>{if(event.key!==logoutKey||!event.newValue)return;logoutPending.current=true;authGeneration.current++;authAbort.current?.abort();clearAuthCaches(useServerAuth);window.location.replace(window.location.pathname+window.location.search);};
    window.addEventListener("storage",receive);
    const restore=(event:PageTransitionEvent)=>{if(event.persisted && localStorage.getItem(logoutKey)&&!localStorage.getItem(sessionKey)){clearAuthCaches(useServerAuth);window.location.replace(window.location.pathname+window.location.search);}};
    window.addEventListener("pageshow",restore);
    return()=>{window.removeEventListener("storage",receive);window.removeEventListener("pageshow",restore);};
  },[]);

  // Navigation model: the sidebar is the only navigator and exactly one page is
  // mounted at a time. "push" adds a browser-history entry (so Back/Forward work),
  // "history" means the URL already changed (Back/Forward/manual hash edit), and
  // "replace" rewrites the current entry (redirects, initial load).
  const navMode = useRef<"push" | "history" | "replace">("push");
  const [pendingNav, setPendingNav] = useState<ShellTab | null>(null);
  const draftNavTargetRef = useRef<{ tab: ShellTab; mode: "push" | "history" | "replace" } | null>(null);
  const draftNavBusyRef = useRef(false);

  async function finishDraftNavigation() {
    if (draftNavBusyRef.current || !draftNavTargetRef.current || !activeTabId) return;
    draftNavBusyRef.current = true;
    try {
      let controller = tabControllers.current.get(activeTabId);
      if (!controller) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        controller = tabControllers.current.get(activeTabId);
      }
      const ok = await controller?.saveForClose();
      if (ok) {
        const target = draftNavTargetRef.current;
        draftNavTargetRef.current = null;
        if (target) showTab(target.tab, target.mode);
      }
    } finally {
      draftNavBusyRef.current = false;
    }
  }

  function syncTabHash(tab: { view: View; recordId?: string }, mode: "push" | "replace") {
    const hash = encodeTabHash(tab);
    if (window.location.hash === hash) return;
    try {
      if (mode === "push") window.history.pushState(null, "", hash);
      else window.history.replaceState(null, "", hash);
    } catch {
      window.location.hash = hash;
    }
  }

  // Drops all per-page state of the page being left.
  function disposeTab(id: string) {
    tabControllers.current.delete(id);
    if (id.startsWith("image:")) {
      const key = id.slice("image:".length);
      setImageTabs((current) => {
        if (!(key in current)) return current;
        const next = { ...current };
        delete next[key];
        return next;
      });
      for (const [src, value] of imageKeys.current) if (value === key) imageKeys.current.delete(src);
    }
    setDirtyMap((map) => {
      if (!(id in map)) return map;
      const next = { ...map };
      delete next[id];
      return next;
    });
  }

  // Replaces the single mounted page with `tab`.
  function showTab(tab: ShellTab, mode: "push" | "replace" | "history") {
    if (activeTabId && activeTabId !== tab.id) disposeTab(activeTabId);
    setTabs([tab]);
    setActiveTabId(tab.id);
    if (mode !== "history") syncTabHash(tab, mode);
    window.scrollTo(0, 0);
  }

  function openView(nextView: View, recordId?: string, label?: string) {
    const mode = navMode.current;
    navMode.current = "push";
    const tab = makeShellTab(nextView, recordId, label ?? (nextView === "editOrder" && recordId ? `أوردر ${recordId}` : undefined));
    if (nextView === "new") setCreatedOrder(null);
    if (tab.id === activeTabId) {
      // Same page: keep it (and its form state) mounted; just realign the URL.
      if (mode !== "history") syncTabHash(tab, "replace");
      return;
    }
    if (activeTab?.view === "draftEdit" || activeTab?.view === "new") {
      if (mode === "history") syncTabHash(activeTab, "replace");
      draftNavTargetRef.current = { tab, mode: "push" };
      void finishDraftNavigation();
      return;
    }
    if (activeTabId && dirtyMap[activeTabId]) {
      // Unsaved changes: ask before leaving. After Back/Forward the URL has already
      // moved, so put it back on the page that stays open.
      if (mode === "history") {
        const current = tabs.find((item) => item.id === activeTabId);
        if (current) syncTabHash(current, "replace");
      }
      setPendingNav(tab);
      setCloseError("");
      return;
    }
    showTab(tab, mode);
  }

  // A form's "cancel": leave to its parent list (guarded like any other navigation).
  function requestCloseTab(id: string) {
    const parent: View = id.startsWith("draftEdit") ? "drafts" : "orders";
    openView(canAccessView(session, parent) ? parent : firstAllowedView(session));
  }

  // Keep previews separate from navigation so dirty order forms remain mounted.
  const [imageTabs, setImageTabs] = useState<Record<string, { src: string; title: string }>>({});
  const imageKeys = useRef(new Map<string, string>());
  const [imagePreview, setImagePreview] = useState<{ src: string; title: string } | null>(null);

  function openImageViewer(src: string, title: string) {
    if (src) setImagePreview({ src, title });
  }

  async function confirmSaveLeave() {
    if (!pendingNav || !activeTabId) return;
    const target = pendingNav;
    const controller = tabControllers.current.get(activeTabId);
    if (!controller) {
      setPendingNav(null);
      showTab(target, "push");
      return;
    }
    setCloseBusy(true);
    setCloseError("");
    try {
      const ok = await controller.saveForClose();
      if (ok) {
        setPendingNav(null);
        showTab(target, "push");
      } else {
        setCloseError("تعذّر حفظ التغييرات. حاول مرة أخرى.");
      }
    } catch {
      setCloseError("تعذّر حفظ التغييرات. حاول مرة أخرى.");
    } finally {
      setCloseBusy(false);
    }
  }

  function discardLeave() {
    if (!pendingNav) return;
    const target = pendingNav;
    setPendingNav(null);
    showTab(target, "push");
  }

  const openViewRef = useRef(openView);
  openViewRef.current = openView;
  const openOrderDetailsRef = useRef(openOrderDetails);
  openOrderDetailsRef.current = openOrderDetails;

  useEffect(() => {
    const onHash = () => {
      const parsed = parseHash();
      navMode.current = "history";
      // Order links resolve to the order's id so a hash with an order number never opens a duplicate page.
      if (parsed.view === "editOrder" && parsed.recordId) openOrderDetailsRef.current(parsed.recordId);
      else openViewRef.current(parsed.view, parsed.recordId);
      navMode.current = "push";
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (!session) {
      setTabs([]);
      setActiveTabId("");
      setDirtyMap({});
      tabControllers.current.clear();
      setPendingNav(null);
      return;
    }
    setTabs((prev) => {
      if (prev.length) return prev;
      const parsed = parseHash();
      const target = canAccessView(session, parsed.view) ? parsed.view : firstAllowedView(session);
      let recordId = target === parsed.view ? parsed.recordId : undefined;
      // Older links address an order by its number; key the details tab by the order's id.
      if (target === "editOrder" && recordId) recordId = findOrderByKey(recordId)?.id ?? recordId;
      const tab = makeShellTab(target, recordId);
      setActiveTabId(tab.id);
      try {
        window.history.replaceState(null, "", encodeTabHash(tab));
      } catch {
        /* ignore */
      }
      return [tab];
    });
  }, [session?.email]);

  useEffect(() => {
    if (!session) return;
    if (!canAccessView(session, view)) {
      navMode.current = "replace";
      openView(firstAllowedView(session));
    }
  }, [session, view]);

  useEffect(() => {
    if (!anyDirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
      return "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [anyDirty]);

  async function uploadOrderImages(order: Order): Promise<Order> {
    // Preserve row positions: upload results are merged back into the live form.
    // Removing blank cards here drops user-added rows and shifts image indexes.
    const items = order.operationItems || [];
    if (!items.length) return order;
    const nextItems = await Promise.all(items.map(async (item) => {
      const uploaded = { ...item };
      if (!order.draft && item.workOrderImage && item.stitches === undefined && !item.stitchesRead) {
        try {
          const {readStitches} = await import("./lib/stitchOcr");
          uploaded.stitches = (await readStitches(item.workOrderImage)) ?? undefined;
          uploaded.stitchesRead = true;
        } catch { /* Saving the order remains possible when OCR is unavailable. */ }
      }
      if (!item.logoImage.startsWith("data:") && !item.workOrderImage.startsWith("data:")) return uploaded;
      if (uploaded.logoImage.startsWith("data:")) {
        const result = await backendJson<{ url: string }>("/api/uploads", {
          method: "POST",
          body: (() => {
            const form = new FormData();
            form.append("file", new File([dataUrlToBlob(uploaded.logoImage)], uploaded.logoFileName || "logo.jpg", { type: "image/jpeg" }));
            return form;
          })(),
        });
        uploaded.logoImage = result.url;
        uploaded.logoImageSource = "upload";
      }
      if (uploaded.workOrderImage.startsWith("data:")) {
        const result = await backendJson<{ url: string }>("/api/uploads", {
          method: "POST",
          body: (() => {
            const form = new FormData();
            form.append("file", new File([dataUrlToBlob(uploaded.workOrderImage)], uploaded.workOrderFileName || "work-order.jpg", { type: "image/jpeg" }));
            return form;
          })(),
        });
        uploaded.workOrderImage = result.url;
        uploaded.workOrderImageSource = "upload";
      }
      return uploaded;
    }));
    return { ...order, operationItems: nextItems };
  }

  async function persistOrder(order: Order, quiet = false): Promise<Order> {
    const exists = orders.some((o) => o.id === order.id) || Boolean(externalOrders[order.id]);
    let orderWithRefs: Order;
    try {
      orderWithRefs = await uploadOrderImages(order);
    } catch {
      throw new Error("تعذر رفع صورة الأوردر. تحقق من الاتصال وأعد المحاولة.");
    }
    const body = JSON.stringify(orderToApi(orderWithRefs));
    // Draft autosaves run while typing, so they must not pop the "saved" message.
    const send = { body, quiet };
    if (exists) {
      try {
        await backendJson(`/api/orders/${encodeURIComponent(order.id)}`, { method: "PUT", ...send });
        return orderWithRefs;
      } catch (error) {
        // Only an order the backend has never seen may fall back to create. Any other
        // failure must surface: the create endpoint answers 200 for an existing id
        // without applying the changes, which would report a lost edit as saved.
        if ((error as { status?: number }).status !== 404) throw error;
      }
    }
    const result = await backendJson<{ id: string; order_number?: string; created?: boolean }>("/api/orders", { method: "POST", ...send });
    if (result.created === false) {
      // The server already had this id (an earlier attempt landed but its answer was lost),
      // and create never rewrites an existing order. Send the latest values as an edit so a
      // retry cannot report a save that dropped them.
      await backendJson(`/api/orders/${encodeURIComponent(result.id)}`, { method: "PUT", ...send });
    }
    return { ...orderWithRefs, id: result.id, order_number: result.order_number || orderWithRefs.order_number };
  }

  // Persistence has already completed. Do not ask the submitted draft to save
  // again: changing draft=false unmounts that form and unregisters its controller.
  function navigateAfterOrderSubmission(view: View) {
    draftNavTargetRef.current = null;
    setPendingNav(null);
    setCloseError("");
    showTab(makeShellTab(view), "push");
  }

  async function saveNew(order: Order): Promise<Order> {
    const saved = await persistOrder(order);
    setOrdersLocal((current) => [saved, ...current.filter((o) => o.id !== saved.id)]);
    addAudit(session, "ORDER_CREATED", "orders", saved.id, undefined, saved);
    setCreatedOrder(saved);
    setSearchGoOrderId(saved.id);
    navigateAfterOrderSubmission("search");
    return saved;
  }

  async function saveEdited(order: Order): Promise<Order> {
    const previous = findOrderByKey(order.id) ?? undefined;
    if (!canEditOrder(previous ?? order)) throw new Error("غير مصرح لك بتعديل هذا الأوردر");
    const saved = await persistOrder(order);
    setOrdersLocal(current => current.map(o => o.id === saved.id ? saved : o));
    setExternalOrders((current) => (current[saved.id] ? { ...current, [saved.id]: saved } : current));
    addAudit(session, "ORDER_EDITED", "orders", saved.id, previous, saved);
    void refreshOrders();
    return saved;
  }

  async function saveDraftOrder(order: Order): Promise<Order> {
    const previous = orders.find((o) => o.id === order.id);
    const saved = await persistOrder(order, true);
    setOrdersLocal((current) => {
      const prev = current.find((o) => o.id === saved.id);
      return prev ? current.map((o) => o.id === saved.id ? saved : o) : [saved, ...current];
    });
    addAudit(session, "ORDER_DRAFTED", "orders", saved.id, previous, saved);
    setSearchGoOrderId(saved.id);
    return saved;
  }

  // Orders opened from a list the shared orders feed does not contain (e.g. an
  // archive row for a role whose feed is filtered) are kept here so their details
  // tab survives the periodic refresh.
  const [externalOrders, setExternalOrders] = useState<Record<string, Order>>({});

  // Which open order-details tabs may be edited, keyed by order id. Editing is
  // only ever allowed when the order was opened from متابعة أوردرات; opening the
  // same (shared) tab from any other section — the whole تشغيل menu, الأرشيف,
  // البحث, حسابات العملاء, توزيع المكن — makes it view-only. Reopening updates the
  // flag, so edit mode is never carried into a view-only context.
  const [orderTabEdit, setOrderTabEdit] = useState<Record<string, boolean>>({});

  function findOrderByKey(key: string): Order | null {
    return orders.find((o) => o.id === key) ?? externalOrders[key] ?? orders.find((o) => o.order_number === key) ?? null;
  }

  function orderDetailsLabel(order: Order) {
    return order.client_name ? `${order.client_name} · ${order.order_number}` : `أوردر ${order.order_number}`;
  }

  /**
   * The one way to open an existing order: the shared order-details tab, keyed by
   * the order's database id. Opening the same order again (from any section)
   * activates its existing tab, so unsaved edits there are kept.
   */
  function openOrderDetails(key: string, fallback?: Order, allowEdit = false) {
    if (!key || !canAccessView(session, "editOrder")) return;
    const order = findOrderByKey(key) ?? fallback ?? null;
    // Without the full orders list, each stage has its own permission (the server enforces the same rule).
    if (order && !hasPermission(session, "orders.view")) {
      const stage = String(order.workStage);
      if (!((stage === "operation" && hasPermission(session, "orders.open")) || (stage === "finishing" && hasPermission(session, "orders.openFinishing")))) return;
    }
    if (order && !orders.some((o) => o.id === order.id) && !externalOrders[order.id]) {
      setExternalOrders((current) => ({ ...current, [order.id]: order }));
    }
    const tabKey = order?.id ?? key;
    // Record whether this open may edit. A view-only open forces the flag off so
    // reopening a tracking edit session from production drops its edit mode.
    setOrderTabEdit((current) => (current[tabKey] === allowEdit ? current : { ...current, [tabKey]: allowEdit }));
    openView("editOrder", tabKey, order ? orderDetailsLabel(order) : undefined);
  }

  // توزيع مكن opens the board in one floating window that survives tab switches;
  // asking again brings the open window to the front.
  const [distWindowOpen, setDistWindowOpen] = useState(false);
  const [distFront, setDistFront] = useState(0);
  const [distDirty, setDistDirty] = useState(false);
  function openDistributionWindow() {
    if (!canAccessView(session, "machineDist")) return;
    if (distWindowOpen) setDistFront((n) => n + 1);
    else setDistWindowOpen(true);
  }
  const workspaceBounds = useCallback(() => {
    const content = document.querySelector("main.content")?.getBoundingClientRect();
    if (!content) return null;
    const topbar = document.querySelector("main.content > .topbar")?.getBoundingClientRect();
    const top = Math.max(content.top, topbar ? topbar.bottom : content.top, 0) + 8;
    // Measured in screen pixels; the window being placed works in page pixels.
    const scale = uiScale();
    return { x: content.left / scale + 8, y: top / scale, w: content.width / scale - 16, h: (Math.min(content.bottom, window.innerHeight) - top) / scale - 8 };
  }, []);

  function openOrderFromSearch(order: Order) {
    openOrderDetails(order.id, order);
  }

  async function sendOrderToOperation(order: Order): Promise<Order> {
    const previous = orders.find((o) => o.id === order.id);
    const saved = await persistOrder(order);
    setOrdersLocal((current) => {
      const prev = current.find((o) => o.id === saved.id);
      return prev ? current.map((o) => o.id === saved.id ? saved : o) : [saved, ...current];
    });
    const readyMade = order.order_type === "ساده";
    addAudit(session, readyMade ? "ORDER_CREATED" : "ORDER_SENT_TO_OPERATION", "orders", saved.id, previous, saved);
    if (!readyMade) setWorkerGoOrderId(saved.id);
    setSentNotice(readyMade ? "تم بحمد الله حفظ الأوردر الساده في الأرشيف وحساب العميل" : "تم حفظ الأوردر وإرساله للتشغيل بحمد الله");
    navigateAfterOrderSubmission("new");
    return saved;
  }

  function resumeDraft(order: Order) {
    openView("draftEdit", order.id, order.client_name ? `مسودة · ${order.client_name}` : undefined);
  }

  async function deleteDraft(order: Order) {
    if (!canDeleteOrder(session?.role ?? "Master")) throw new Error("غير مصرح لك بحذف المسودة");
    const current = orders.find((o) => o.id === order.id);
    if (!current || !current.draft) throw new Error("هذا الأوردر لم يعد مسودة محفوظة مؤقتًا");
    await backendJson(`/api/orders/${encodeURIComponent(order.id)}`, { method: "DELETE" });
    setOrdersLocal((list) => list.filter((o) => o.id !== order.id));
    addAudit(session, "ORDER_DELETED", "orders", order.id, current, undefined);
  }

  const currentRole = session?.role ?? "Master";
  // Mirrors the backend rule on PUT /api/orders/:id (the backend stays authoritative).
  function canEditOrder(order: Order) {
    if (!hasPermission(session, "orders.edit")) return false;
    if (!["Master", "Helper", "Operator", "Supervisor"].includes(currentRole)) return false;
    if (currentRole === "Helper" && !["NEW", "SENT_TO_WORKER"].includes(order.apiStatus || "NEW")) return false;
    return true;
  }
  const visibleOrders = roleOrders(currentRole, orders);
  const isMaster = currentRole === "Master";
  const isOperator = currentRole === "Operator" || currentRole === "Helper";
  const isSupervisor = currentRole === "Supervisor" || currentRole === "Worker";
  const isFinishing = currentRole === "Finishing" || currentRole === "Finish";
  const canPrintCreatedOrder = hasPermission(session, "orders.print") || hasPermission(session, "operation.print");
  const sidebarItems = useMemo<SidebarItemConfig[]>(() => {
    const all: SidebarItemConfig[] = [
      { id: "dashboard", label: "نظرة عامة", visible: true, icon: LayoutDashboard },
      {
        id: "main", label: "الرئيسية", visible: true, icon: Home,
        children: [
          { id: "new", label: "اوردر جديد", visible: true, icon: FilePlus },
          { id: "drafts", label: "حفظ مؤقت", visible: true, icon: Clock },
          { id: "addCustomer", label: "إضافة عميل", visible: true, icon: UserPlus },
          { id: "orders", label: "متابعة أوردرات", visible: true, icon: ClipboardList },
          { id: "archive", label: "أرشيف", visible: true, icon: Archive },
        ],
      },
      {
        id: "operation", label: "تشغيل", visible: true, icon: Cog,
        children: [
          { id: "worker", label: "تشغيل تطريز", visible: true, icon: Cog },
          { id: "print", label: "طباعه", visible: true, icon: Printer },
          { id: "sewing", label: "خياطه", visible: true, icon: Scissors },
        ],
      },
      { id: "finish", label: "التشطيب", visible: true, icon: Wrench },
      {
        id: "warehouse", label: "المخزن", visible: true, icon: PackagePlus,
        children: [
          { id: "stock", label: "المخزون والطلبات", visible: true, icon: ClipboardList },
          { id: "products", label: "المنتجات", visible: true, icon: ShoppingBag },
          { id: "addProduct", label: "إضافة منتج", visible: true, icon: PackagePlus },
        ],
      },
      { id: "purchases", label: "قسم مشتريات", visible: true, icon: ShoppingBag },
      {
        id: "customers", label: "العملاء", visible: true, icon: Users,
        children: [
          { id: "customers", label: "جميع العملاء", visible: true, icon: Users },
        ],
      },
      { id: "machineDist", label: "توزيع المكن", visible: false, icon: LayoutGrid },
      { id: "finance", label: "مصروفات وإيرادات", visible: true, icon: WalletCards },
      { id: "attendance", label: "الحضور والانصراف", visible: true, icon: CalendarClock },
      // Hidden from the side menu for now; set visible back to true to restore.
      { id: "reports", label: "التقارير", visible: false, icon: BarChart3 },
      { id: "audit", label: "سجل العمليات", visible: false, icon: History },
      { id: "settings", label: "الإعدادات", visible: true, icon: Settings },
    ];
    return all
      .filter((item) => item.visible)
      .map(item => item.children ? {...item, children: item.children.filter(child => child.visible && canAccessView(session, child.id as View))} : item)
      .filter(item => item.children ? item.children.length > 0 : canAccessView(session, item.id as View));
  }, [session]);

  function selectSidebarView(nextView: View) {
    openView(nextView);
    if (window.innerWidth <= 1024) setDrawerOpen(false);
  }

  async function openNotification(notice: AppNotification) {
    setNotificationError("");
    try {
      await backendJson(`/api/notifications/${encodeURIComponent(notice.id)}/read`, { method: "PATCH" });
      await refreshNotifications();
      setNotificationsOpen(false);
      if (notice.target_kind === "operation" && canAccessView(session, "worker")) openView("worker");
      else if (notice.target_kind === "finishing" && canAccessView(session, "finish")) openView("finish");
      else if (notice.target_kind === "finance" && canAccessView(session, "finance")) openView("finance");
      else if (notice.target_kind === "stock" && canAccessView(session, "stock")) openView("stock");
      else if (notice.target_kind === "purchases" && canAccessView(session, "purchases")) openView("purchases");
      else if (notice.target_kind === "order" && notice.target_id && canAccessView(session, "editOrder")) {
        const payload = await backendJson<{ order: Record<string, unknown> }>(`/api/orders/${encodeURIComponent(notice.target_id)}`);
        openOrderDetails(notice.target_id, orderFromApi(payload.order));
      }
    } catch {
      setNotificationError("تعذر فتح الإشعار. حاول مرة أخرى.");
      setNotificationsOpen(true);
    }
  }

  async function markAllNotificationsRead() {
    try {
      await backendJson("/api/notifications/read-all", { method: "PATCH" });
      await refreshNotifications();
    } catch {
      setNotificationError("تعذر تحديث الإشعارات. حاول مرة أخرى.");
    }
  }

  // Clicking a sidebar parent section opens its in-content card menu (keyed by the
  // section id) instead of jumping to the first subpage.
  function openSectionMenu(section: SidebarItemConfig) {
    openView("menu", section.id, section.label);
    if (window.innerWidth <= 1024) setDrawerOpen(false);
  }

  async function logout() {
    if(logoutPending.current)return;
    logoutPending.current=true;authGeneration.current++;authAbort.current?.abort();setLogoutBusy(true);setLogoutError("");
    try {
      if(useServerAuth){const response=await fetch("/api/auth/logout",{method:"POST",credentials:"include",cache:"no-store"});if(!response.ok)throw new Error("تعذر تسجيل الخروج. حاول مرة أخرى.");}
      clearAuthCaches(useServerAuth);
      localStorage.setItem(logoutKey,JSON.stringify({at:Date.now(),nonce:Math.random()}));
      // Full navigation destroys per-user in-memory queries/dialogs and removes protected hashes.
      window.location.replace(window.location.pathname+window.location.search);
    }catch(error){logoutPending.current=false;setLogoutBusy(false);setLogoutError(error instanceof Error?error.message:"تعذر تسجيل الخروج. حاول مرة أخرى.");}
  }

  function login(nextSession:Session){localStorage.removeItem(logoutKey);logoutPending.current=false;authGeneration.current++;setLogoutError("");setSession(nextSession);}


  if (useServerAuth && !sessionReady) {
    return (
      <main className="login-page" dir="rtl">
        <div className="login-card">
          <BrandLogo className="login-logo" />
          <p className="muted">جار التحقق من الجلسة...</p>
        </div>
      </main>
    );
  }

  if (!session) return <Login onLogin={login} />;
  const routeAllowed = canAccessView(session, view);
  const settingsCapabilities: SettingsCapabilities = {
    createUsers: hasPermission(session, "users.create"),
    editUsers: hasPermission(session, "users.edit"),
    deleteUsers: hasPermission(session, "users.delete"),
    deactivateUsers: hasPermission(session, "users.deactivate"),
    resetPassword: hasPermission(session, "users.resetPassword"),
    resetAllPasswords: hasPermission(session, "users.resetAllPasswords"),
    createRoles: hasPermission(session, "roles.create"),
    editRoles: hasPermission(session, "roles.edit"),
    deleteRoles: hasPermission(session, "roles.delete"),
    managePermissions: hasPermission(session, "permissions.manage"),
    createMachines: hasPermission(session,"machines.create"),
    editMachines: hasPermission(session,"machines.edit"),
  };

  // Every رقم الأوردر link in every section opens the same shared order-details
  // tab; roles that cannot open order details get plain text instead of a dead
  // link. Only the link in متابعة أوردرات opens it editable (subject to the edit
  // permission); every other section opens it view-only.
  const canOpenOrder = canAccessView(session, "editOrder");
  const onOrderNumberClick = canOpenOrder ? (key: string, order?: Order) => openOrderDetails(key, order, false) : undefined;
  const onOrderNumberClickTracking = canOpenOrder ? (key: string, order?: Order) => openOrderDetails(key, order, hasPermission(session, "orders.view")) : undefined;

  const reportDirty = (id: string) => (dirty: boolean) => {
    setDirtyMap((map) => (map[id] === dirty ? map : { ...map, [id]: dirty }));
  };

  const registerTabActions = (id: string) => (actions: { saveForClose: () => Promise<boolean> } | null) => {
    if (actions) tabControllers.current.set(id, actions);
    else tabControllers.current.delete(id);
  };

  function renderTabContent(tab: ShellTab) {
    if (!session) return null;
    switch (tab.view) {
      case "image": {
        const image = tab.recordId ? imageTabs[tab.recordId] : undefined;
        if (!image) return <ErrorPanel message="الصورة لم تعد متاحة. افتحها مرة أخرى من الأوردر." />;
        return <ImageViewer src={image.src} title={image.title} />;
      }
      case "dashboard":
        return <Dashboard setView={(next) => openView(next)} canOpen={(next) => canAccessView(session, next)} canSeeFinancials={hasPermission(session,'dailyAccounts.view')} />;
      case "menu": {
        // العملاء opens the customer search/filter page directly; its subpages stay
        // reachable from the sidebar dropdown. Other sections show a card menu.
        if (tab.recordId === "customers") {
          return <CustomerAccounts orders={orders} customers={customers} session={session} setOrders={setOrders} parties={parties} onCustomerClick={(id) => { if (id && canAccessView(session, "customerLedger")) openView("customerLedger", id); }} onOrderClick={onOrderNumberClick} />;
        }
        const section = sidebarItems.find((item) => item.id === tab.recordId);
        if (!section || !section.children?.length) return <ErrorPanel message="القائمة غير متاحة" />;
        return <SectionMenu section={section} canAccess={(nextView) => canAccessView(session, nextView)} onSelect={(nextView) => selectSidebarView(nextView)} />;
      }
      case "orders":
        return <OrdersPage orders={orders} setOrders={setOrders} session={session} hideFinished onCustomerClick={(code, name) => setCustomerDrawer({ code, name })} onOrderClick={onOrderNumberClickTracking} />;
      case "new":
        return <OrderForm customers={customers} products={products} parties={parties} canAddProduct={isMaster || isOperator} canManageParties={isMaster} onCreateParty={createParty} onUpdateParty={updateParty} onAddProduct={() => openView("addProduct")} onSave={saveNew} onSaveDraft={saveDraftOrder} onDraftCompleted={() => { setSentNotice("تم حفظ الأوردر مؤقتًا بحمد الله"); navigateAfterOrderSubmission("new"); }} onSendToProduction={sendOrderToOperation} onCancel={() => requestCloseTab(tab.id)} onViewImage={openImageViewer} onOpenOrder={openOrderFromSearch} onPrint={(order) => printOrderFromForm(order, orders)} tabId={tab.id} closeSaveMode="draft" onDirtyChange={reportDirty(tab.id)} registerActions={registerTabActions(tab.id)} onRetryDraftNavigation={() => { if (draftNavTargetRef.current) void finishDraftNavigation(); else void tabControllers.current.get(tab.id)?.saveForClose(); }} />;
      case "drafts":
        return <DraftsPage orders={orders} onResume={resumeDraft} onDelete={canDeleteOrder(currentRole) ? deleteDraft : undefined} />;
      case "draftEdit": {
        const draft = tab.recordId ? orders.find((item) => item.id === tab.recordId && item.draft) : null;
        if (!draft) return <ErrorPanel message="لم يتم العثور على المسودة المطلوبة" />;
        return <OrderForm initial={draft} startAsDraft customers={customers} products={products} parties={parties} canAddProduct={isMaster || isOperator} canManageParties={isMaster} onCreateParty={createParty} onUpdateParty={updateParty} onAddProduct={() => openView("addProduct")} onSave={(order) => saveDraftOrder({ ...order, draft: true, workStage: "new", order_status: "جديد" })} onSaveDraft={saveDraftOrder} onDraftCompleted={() => { setSentNotice("تم حفظ الأوردر مؤقتًا بحمد الله"); navigateAfterOrderSubmission("new"); }} onSendToProduction={sendOrderToOperation} onCancel={() => requestCloseTab(tab.id)} onViewImage={openImageViewer} onOpenOrder={openOrderFromSearch} onPrint={(order) => printOrderFromForm(order, orders)} tabId={tab.id} closeSaveMode="draft" onDirtyChange={reportDirty(tab.id)} registerActions={registerTabActions(tab.id)} onRetryDraftNavigation={() => { if (draftNavTargetRef.current) void finishDraftNavigation(); else void tabControllers.current.get(tab.id)?.saveForClose(); }} />;
      }
      case "editOrder": {
        const order = tab.recordId ? findOrderByKey(tab.recordId) : null;
        if (!order) return <ErrorPanel message="لم يتم العثور على الأوردر المطلوب" />;
        return <OrderForm initial={order} customers={customers} products={products} parties={parties} canAddProduct={isMaster || isOperator} canManageParties={isMaster} onCreateParty={createParty} onUpdateParty={updateParty} onAddProduct={() => openView("addProduct")} onSave={saveEdited} onSaveDraft={saveDraftOrder} onDraftCompleted={() => { setSentNotice("تم حفظ الأوردر مؤقتًا بحمد الله"); navigateAfterOrderSubmission("new"); }} onSendToProduction={sendOrderToOperation} onCancel={() => requestCloseTab(tab.id)} canEdit={canEditOrder(order) && (orderTabEdit[tab.recordId ?? ""] ?? false)} onViewImage={openImageViewer} onOpenOrder={openOrderFromSearch} onPrint={(ord) => printOrderFromForm(ord, orders)} tabId={tab.id} closeSaveMode="save" onDirtyChange={reportDirty(tab.id)} registerActions={registerTabActions(tab.id)} />;
      }
      case "addCustomer":
        return <AddCustomerPage customers={customers} setCustomers={setCustomers} session={session} parties={parties} canManageParties={isMaster} onCreateParty={createParty} onUpdateParty={updateParty} tabId={tab.id} onDirtyChange={reportDirty(tab.id)} registerActions={registerTabActions(tab.id)} />;
      case "addProduct":
        return <ProductManagerPage products={products} setProducts={setProducts} session={session} />;
      case "products":
        return <ProductsListPage products={products} setProducts={setProducts} session={session} />;
      case "search":
        return <SearchPage orders={orders} setOrders={setOrders} session={session} goToOrderId={searchGoOrderId} onGoToOrderHandled={() => setSearchGoOrderId(null)} onCustomerClick={(code, name) => setCustomerDrawer({ code, name })} onOrderClick={onOrderNumberClick} />;
      case "worker":
        return <OrdersPage orders={orders} setOrders={setOrders} session={session} queue="worker" machines={machines} goToOrderId={workerGoOrderId} onGoToOrderHandled={() => setWorkerGoOrderId(null)} onFinished={(id) => setFinishGoOrderId(id)} onCustomerClick={(code, name) => setCustomerDrawer({ code, name })} onOrderClick={onOrderNumberClick} onDistribute={openDistributionWindow} />;
      case "machineDist":
        return <MachineDistributionPage orders={orders} session={session} machines={machines} onMachinesChanged={refreshMachines} onOrderClick={onOrderNumberClick} />;
      case "finish":
        return <OrdersPage orders={orders} setOrders={setOrders} session={session} queue="finish" goToOrderId={finishGoOrderId} onGoToOrderHandled={() => setFinishGoOrderId(null)} onCustomerClick={(code, name) => setCustomerDrawer({ code, name })} onOrderClick={onOrderNumberClick} />;
      case "print":
        return <OrdersPage orders={orders} setOrders={setOrders} session={session} queue="printing" goToOrderId={printingGoOrderId} onGoToOrderHandled={() => setPrintingGoOrderId(null)} onCustomerClick={(code, name) => setCustomerDrawer({ code, name })} onOrderClick={onOrderNumberClick} />;
      case "sewing":
        return <OrdersPage orders={orders} setOrders={setOrders} session={session} queue="sewing" goToOrderId={sewingGoOrderId} onGoToOrderHandled={() => setSewingGoOrderId(null)} onCustomerClick={(code, name) => setCustomerDrawer({ code, name })} onOrderClick={onOrderNumberClick} />;
      case "archive":
        return <ArchivePage customers={customers} setOrders={setOrders} session={session} setView={(next) => openView(next)} onCustomerClick={(code, name) => setCustomerDrawer({ code, name })} onOrderClick={onOrderNumberClickTracking} />;
      case "customers":
        return <CustomerAccounts orders={orders} customers={customers} session={session} setOrders={setOrders} parties={parties} onCustomerClick={(id) => { if (id && canAccessView(session, "customerLedger")) openView("customerLedger", id); }} onOrderClick={onOrderNumberClick} />;
      case "customerLedger":
        return <CustomerLedgerPage customers={customers} parties={parties.filter((item) => item.active).map((item) => item.name)} session={session} initialCustomerId={tab.recordId} onOrderClick={onOrderNumberClick} />;
      case "customerAccounts":
        return <CustomerAccountsPage orders={orders} customers={customers} session={session} onOrderClick={onOrderNumberClick} />;
      case "finance":
        return <FinancialWorkspaces onOrderClick={onOrderNumberClick} renderTransactions={(period,permissions)=><FinancePageModern period={period} onOrderClick={onOrderNumberClick} session={{...session,permissions:permissions as PermissionKey[]}} />} isMaster={session.role === "Master"} />;
      case "reports":
        return <ReportsPage session={session} />;
      case "import":
        return <ImportExport orders={orders} setOrders={setOrders} session={session} />;
      case "attendance":
        return <AttendancePage session={session} />;
      case "audit":
        return <AuditLog />;
      case "settings":
        return (
          <SettingsPage
            username={session.username || ""}
            role={session.role}
            isMaster={session.role === "Master"}
            useRemoteSettings={useServerAuth || !isLocalHost}
            permissionGroups={permissionGroups}
            capabilities={settingsCapabilities}
            accountPanel={<OptionalPasswordChangePanel session={session} />}
            localMachines={machines}
            parties={parties}
            customers={customers}
            nextCustomerCode={(party) => nextCustomerCode(customers, party)}
            onCustomersSaved={refreshCustomers}
            onCreateParty={handleCreateParty}
            onUpdateParty={handleUpdateParty}
            onAudit={(action, entityType, entityId, oldValue, newValue) => addAudit(session, action, entityType, entityId, oldValue, newValue)}
          />
        );
      case "stock":
        return <StockPage canAdjust={hasPermission(session, "stock.adjust")} canRequest={hasPermission(session, "stock.request")} canAnswer={hasPermission(session, "stock.fulfill")} request={backendJson} />;
      case "purchases":
        return <PurchasesPage canCreate={hasPermission(session, "purchases.create")} canFulfill={hasPermission(session, "purchases.fulfill")} request={backendJson} />;
      case "alerts":
        return <section className="panel"><h2>تنبيهات التسليم</h2><div className="alerts-list">{buildAlerts(visibleOrders, hasPermission(session,'dailyAccounts.view')).map((alert, index) => <AlertItem key={`${alert.order.id}-${index}`} alert={alert} />)}</div></section>;
      default:
        return null;
    }
  }

  return (
    <div className={`app${drawerOpen ? " sidebar-open" : " sidebar-collapsed"}`} dir="rtl" onInputCapture={normalizeInputDigits}>
      <Sidebar
        items={sidebarItems}
        activeView={view === "menu" ? ((activeTab?.recordId as View) ?? "dashboard") : view === "editOrder" || view === "search" ? "orders" : view === "draftEdit" ? "drafts" : view}
        drawerOpen={drawerOpen}
        onSelect={selectSidebarView}
        onOpenSection={openSectionMenu}
        onLogout={logout}
        logoutBusy={logoutBusy}
        onCloseDrawer={() => setDrawerOpen(false)}
      />
      <main className="content">
        {logoutError && <p className="notice error" role="alert">{logoutError}</p>}
        <header className="topbar">
          <button type="button" className="hamburger-btn" aria-label={drawerOpen ? "إغلاق القائمة" : "فتح القائمة"} aria-expanded={drawerOpen} aria-controls="zunion-sidebar" onClick={() => setDrawerOpen((open) => !open)}><Menu size={24} /></button>
          <div className="topbar-current">
            <span className="topbar-current-label">المستخدم الحالي</span>
            <strong className="topbar-current-name">{session.username || session.fullName || <EmailText email={session.email} className="account-email" />}</strong>
          </div>
          <div className="topbar-notifications" ref={notificationRef}>
            <button type="button" className="topbar-bell" aria-label={`الإشعارات${notificationFeed.unreadCount ? `، ${notificationFeed.unreadCount} غير مقروء` : ""}`} aria-expanded={notificationsOpen} onClick={() => { setNotificationsOpen((open) => !open); if (!notificationsOpen) void refreshNotifications(); }}>
              <Bell size={20} />{notificationFeed.unreadCount > 0 && <span className="topbar-notification-count">{notificationFeed.unreadCount > 99 ? "99+" : notificationFeed.unreadCount}</span>}
            </button>
            {notificationsOpen && <section className="notification-panel" role="dialog" aria-label="الإشعارات" dir="rtl"><PopupWindowControls onClose={() => setNotificationsOpen(false)} />
              <div className="notification-panel-head"><h2>الإشعارات <span>{notificationFeed.unreadCount}</span></h2><button type="button" onClick={() => void markAllNotificationsRead()} disabled={!notificationFeed.unreadCount}>تحديد الكل كمقروء</button></div>
              {notificationError && <p className="notification-error" role="alert">{notificationError} <button type="button" onClick={() => void refreshNotifications()}>إعادة المحاولة</button></p>}
              {notificationFeed.notifications.length ? <div className="notification-list">{notificationFeed.notifications.map((notice) => <button type="button" key={notice.id} className={`notification-item${notice.read_at ? "" : " unread"}`} onClick={() => void openNotification(notice)}>
                <strong>{notice.title}</strong><span>{notice.body}</span><small>{formatDateTimeCairo(notice.created_at)}</small>
              </button>)}</div> : <p className="notification-empty">لا توجد إشعارات</p>}
            </section>}
          </div>
          <ToolsMenu owner={session.username ?? session.role} />
          <ThemeToggle />
          <div className="topbar-brand" dir="ltr">zunion system control</div>
        </header>
        <section className="page">
          {!routeAllowed && <ErrorPanel message="غير مصرح لك بالدخول إلى هذه الصفحة" />}
          {routeAllowed && <>
          {sentNotice && (
            <section className="panel created-order-panel">
              <div>
                <h2>{sentNotice}</h2>
              </div>
            </section>
          )}
          {createdOrder && (
            <section className="panel created-order-panel">
              <div>
                <h2>تم إنشاء الأوردر وحفظه بحمد الله</h2>
                <p className="muted">رقم الأوردر: <span className="data-value">{createdOrder.order_number}</span></p>
              </div>
              {canPrintCreatedOrder && (
                <div className="created-order-actions">
                  <QrImage text={orderQrUrl(createdOrder)} size={72} className="created-order-qr" />
                  <button type="button" className="ghost-btn print-order-btn" onClick={() => {
                    addAudit(session, "ORDER_PRINTED", "orders", createdOrder.id);
                    printOrderDocument(createdOrder, session);
                  }}>
                    <Printer size={16} />
                    طباعة الأوردر
                  </button>
                </div>
              )}
            </section>
          )}
          {tabs.map((tab) => (
            <div key={tab.id} className="tab-pane" hidden={tab.id !== activeTabId}>
              {renderTabContent(tab)}
            </div>
          ))}
          </>}
        </section>
      </main>
      {imagePreview && (
        <DraggableDialog
          dialogClassName="image-preview-window"
          headClassName="image-preview-window-head"
          ariaLabel={`معاينة ${imagePreview.title}`}
          title={<h2>{imagePreview.title}</h2>}
          windowControls
          defaultSize={{ w: 1000, h: 720 }}
          onClose={() => setImagePreview(null)}
        >
          <ImageViewer key={imagePreview.src} src={imagePreview.src} title={imagePreview.title} />
        </DraggableDialog>
      )}
      {distWindowOpen && session && canAccessView(session, "machineDist") && (
        <DraggableDialog
          dialogClassName="dist-window"
          headClassName="dist-window-head"
          ariaLabel="توزيع المكن"
          title={<h2>توزيع المكن</h2>}
          windowControls
          minimizedLabel="توزيع المكن"
          defaultSize={{ w: 1180, h: 720 }}
          maximizeBounds={workspaceBounds}
          frontSignal={distFront}
          dirty={distDirty}
          onClose={() => { setDistWindowOpen(false); setDistDirty(false); }}
        >
          <div className="dist-window-body">
            <MachineDistributionPage orders={orders} session={session} machines={machines} onMachinesChanged={refreshMachines} onOrderClick={onOrderNumberClick} onDirtyChange={setDistDirty} />
          </div>
        </DraggableDialog>
      )}
      <CustomerDrawer open={!!customerDrawer} onClose={() => setCustomerDrawer(null)} customerCode={customerDrawer?.code || ""} customerName={customerDrawer?.name || ""} customers={customers} orders={orders} session={session} setView={(next) => openView(next)} onOrderClick={onOrderNumberClick ? (key) => { setCustomerDrawer(null); onOrderNumberClick(key); } : undefined}  onOpenAccount={(customerId) => { setCustomerDrawer(null); openView("customerLedger", customerId); }} />
      <OrderDetailsDrawer open={!!orderDrawerOrder} onClose={() => setOrderDrawerOrderNumber(null)} order={orderDrawerOrder} customers={customers} setOrders={setOrders} session={session} setView={(next) => openView(next)} onCustomerClick={(code, name) => { setOrderDrawerOrderNumber(null); setCustomerDrawer({ code, name }); }} />
      <ProductDrawer open={!!productDrawer} onClose={() => setProductDrawer(null)} product={productDrawer} orders={orders} setView={(next) => openView(next)} />
      <UserDrawer open={!!userDrawer} onClose={() => setUserDrawer(null)} user={userDrawer} orders={orders} />
      {pendingNav && (
        <div className="tab-confirm-overlay" role="presentation" onClick={() => { if (!closeBusy) setPendingNav(null); }}>
          <div className="tab-confirm" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}><PopupWindowControls onClose={() => setPendingNav(null)} />
            <h3>توجد تغييرات غير محفوظة</h3>
            <p className="muted">هل تريد حفظ التغييرات قبل مغادرة هذه الصفحة؟</p>
            {closeError && <p className="tab-confirm-error">{closeError}</p>}
            <div className="tab-confirm-actions">
              <button type="button" className="primary-btn" onClick={() => void confirmSaveLeave()} disabled={closeBusy}>{closeBusy ? "جارٍ الحفظ..." : "حفظ ومتابعة"}</button>
              <button type="button" className="ghost-btn" onClick={discardLeave} disabled={closeBusy}>تجاهل التغييرات</button>
              <button type="button" className="ghost-btn" onClick={() => setPendingNav(null)} disabled={closeBusy}>البقاء في الصفحة</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <ZunionApp />
    </AppErrorBoundary>
  );
}
