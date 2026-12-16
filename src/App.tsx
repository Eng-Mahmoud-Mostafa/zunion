import ThemeToggle from "./components/ThemeToggle";
import ToolsMenu from "./components/ToolsMenu";
import { uiScale } from "./utils/uiScale";
import { StitchCount } from "./components/StitchCount";
import { buildOrderPrintHtml, buildFinishingLabelHtml } from "./lib/orderPrint";
import { PopupWindowControls } from "./components/PopupWindowControls";
import { roleLabel } from "../shared/roles";
import FinanceReferenceDashboard from "./components/FinanceReferenceDashboard";
import FinanceCatalogAdd, {type FinancialIdentity} from './components/FinanceCatalogAdd';
import FinancialOrderPicker,{type FinancialOrderOption} from './components/FinancialOrderPicker';
import FinancialWorkspaces from "./components/FinancialWorkspaces";
import { showToast } from "./utils/successToast";
import { MinimizedChip } from "./components/MinimizedChip";
import { creatorName as orderCreatedBy } from "./lib/creatorName";
import { logoutKey, clearAuthCaches } from "./lib/authLifecycle";
import { publishProductionChange, subscribeProductionChanges } from "./lib/productionSync";
import ProductionTools, { useProductionQueue } from "./components/ProductionTools";
﻿import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import * as XLSX from "xlsx";
import {
  ArrowDownCircle,
  ArrowUpDown,
  Archive,
  BadgeInfo,
  Banknote,
  BarChart3,
  Bell,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle,
  ChevronDown,
  ChevronLeft,
  CircleDollarSign,
  ClipboardList,
  Clock,
  Cog,
  History,
  Copy,
  Download,
  Eye,
  EyeOff,
  FilePlus,
  FileText,
  Home,
  Image,
  ImageOff,
  KeyRound,
  Landmark,
  LayoutDashboard,
  LayoutGrid,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  Maximize2,
  Menu,
  Minus,
  PackagePlus,
  Paintbrush,
  Pencil,
  Phone,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  Save,
  Search,
  Send,
  Scissors,
  Settings,
  ShoppingBag,
  Star,
  Trash2,
  Truck,
  User,
  UserPlus,
  Users,
  Wallet,
  WifiOff,
  WalletCards,
  Wrench,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
  Square,
  type LucideIcon,
  CircleCheck,
} from "lucide-react";
import { BrandLogo } from "./components/BrandLogo";
import { LoginShell } from "./components/LoginShell";
import CustomerLedgerPage from "./components/CustomerLedgerPage";
import CustomerAccountsPage from "./components/CustomerAccountsPage";
import { DraggableDialog } from "./components/DraggableDialog";
import { PartySelect, activePartyNames } from "./components/PartyManager";
import CustomerTracking from "./components/CustomerTracking";
import StockPage from "./components/StockPage";
import PurchasesPage from "./components/PurchasesPage";
import SettingsPage, { type SettingsCapabilities } from "./components/SettingsPage";
import { formatDateArabic, formatDateTimeCairo, formatDateTimeEnglish, formatMoney, formatNumber, normalizeDigitsToEnglish } from "./utils/formatters";
import {
  getDashboardStats,
  getMonthlyFinancialStats,
  getOperationStats,
  getReportsData,
  createTransaction,
  type DashboardStats,
  type DbOrder,
  type DbTransaction,
  type OperationStats,
  type ReportsData,
} from "./services/statsService";
import { pollWhileVisible } from "./lib/polling";
import { allPermissionKeys, roleDefaultPermissions, type PermissionKey } from "../shared/permissions";
import { ORDER_TYPE_OPTIONS, LEGACY_ORDER_TYPES, isPrintingType, isSewingType } from "../shared/orderTypes";

type OrderStatus = "جديد" | "في التشغيل" | "في التشطيب" | "جاهز" | "تم التسليم" | "مشكلة جودة" | "متأخر";
type WorkflowStage = "أوردر جديد" | "يروح للتشغيل" | "التشغيل" | "يروح للتشطيب" | "التشطيب" | "الشغل جاهز" | "تم التسليم";
type WorkStage = "new" | "operation" | "finishing" | "completed" | "cancelled";
type View = "stock" | "purchases" | "dashboard" | "orders" | "new" | "editOrder" | "drafts" | "draftEdit" | "addCustomer" | "addProduct" | "products" | "search" | "worker" | "machineDist" | "finish" | "print" | "sewing" | "archive" | "customers" | "customerAccounts" | "customerLedger" | "finance" | "reports" | "audit" | "import" | "attendance" | "alerts" | "settings" | "menu" | "image";
type Role = string;
type Session = { email: string; username?: string; fullName?: string; role: Role; expiresAt: string; loggedInAt: string; mustChangePassword?: boolean; tokenVersion?: number; permissions?: PermissionKey[] };
type AppNotification = { id: string; kind: string; title: string; body: string; target_kind: string; target_id: string | null; created_at: string; read_at: string | null };
type NotificationFeed = { notifications: AppNotification[]; unreadCount: number };
type OrderItem = {
  id: string;
  product_name: string;
  details: string;
  product_image_url: string;
  logo_url: string;
  logo_place: string;
  quantity: number;
  price: number;
  total: number;
  quality: string;
  status: string;
};
type OperationItem = {
  method: string;
  stitches?: number;
  stitchesRead?: boolean;
  logoImage: string;
  logoFileName?: string;
  logoImageSource?: "upload" | "clipboard";
  logoImageSize?: number;
  workOrderImage: string;
  workOrderFileName?: string;
  workOrderImageSource?: "upload" | "clipboard";
  workOrderImageSize?: number;
};
type Customer = {
  id: string;
  source_person: string;
  source_party_id?: string;
  client_name: string;
  client_code: string;
  phone: string;
  email?: string;
  address?: string;
  old_balance: number;
  notes: string;
  created_at: string;
};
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
type Product = {
  id: string;
  name: string;
  details: string;
  price?: number;
  active?: boolean;
  status?: "active" | "inactive";
  logoPlacement?: string;
  defaultQuantity?: number;
  defaultPrice?: number | null;
  defaultTotal?: number | null;
  quality?: string;
  unit?: string;
  productImage?: string;
  logoImage?: string;
  productImageName?: string;
  logoImageName?: string;
  materials?: string[];
  operationMethods?: string[];
  created_at: string;
};
type AuditEntry = {
  id: string;
  user_email: string;
  user_role: Role;
  action: string;
  entity_type: string;
  entity_id?: string;
  old_value?: unknown;
  new_value?: unknown;
  created_at: string;
};
type Alert = { label: string; order: Order; tone?: "late" };

type Order = {
  id: string;
  customer_id?: string;
  created_by: string;
  order_number: string;
  source_person: string;
  source_party_id?: string;
  client_name: string;
  client_code: string;
  phone: string;
  delivery_date: string;
  price: number;
  quantity: number;
  total: number;
  paid: number;
  remaining: number;
  old_balance: number;
  net_balance: number;
  order_type: string;
  productId?: string;
  productName?: string;
  /** Optional free-text colour (اللون); existing orders may have none. */
  color?: string;
  paymentMethod?: string;
  customPaymentMethod?: string;
  customParty?: string;
  materialsStatus?: string;
  machineName?: string;
  worker_name?: string;
  sewing_worker?: string;
  sewing_status?: string;
  printing_worker?: string;
  printing_status?: string;
  finishing_worker?: string;
  operationWorkers?: string[];
  operationSupervisors?: string[];
  operationMethods?: string[];
  operationItems?: OperationItem[];
  operationAttachments?: { method: string; workOrder: boolean; logo: boolean }[];
  logoFileName?: string;
  workOrderFileName?: string;
  details: string;
  logo_place: string;
  logoName?: string;
  items: OrderItem[];
  logo_status: string;
  logo_image_url: string;
  work_order_image_url: string;
  quality_notes: string;
  damaged_pieces: number;
  operation_status: string;
  finishing_status: string;
  production_notes: string;
  finishing_notes: string;
  draft: boolean;
  order_status: OrderStatus;
  workStage: WorkStage;
  workflow_stage: WorkflowStage;
  client_message: string;
  notes: string;
  internal_notes: string;
  created_at: string;
  updated_at: string;
  completedAt: string;
  /** Server-side fields: never sent back on save. */
  creator_name?: string;
  edit_count?: number;
  last_editor_name?: string;
  last_edited_at?: string;
  /**
   * The backend status as loaded and the status the form would derive from it.
   * When an edit leaves the derived status unchanged, the loaded status is sent
   * back, so saving unrelated fields never rewrites e.g. WORKER_STARTED.
   */
  apiStatus?: string;
  apiStatusDerived?: string;
};

const allowedEmail = "mahmoudmostafa3104@gmail.com";
const storageKey = "zunion-local-orders-v2";
const sessionKey = "zunion-local-session";
const auditKey = "zunion-local-audit-v1";
const customersKey = "zunion-local-customers-v1";
const financeKey = "zunion-local-finance-v1";
const productsKey = "zunion-local-products-v1";
const localPasswordsKey = "zunion-local-passwords-v1";
const resetCodeKey = "zunion-local-reset-v1";
const managedUsersKey = "zunion-managed-users-v1";
const managedRolesKey = "zunion-managed-roles-v1";
const recentSearchesKey = "zunion-local-recent-searches-v1";
const recentOrdersKey = "zunion-local-recent-orders-v1";
const recentCustomersKey = "zunion-local-recent-customers-v1";
const pinnedItemsKey = "zunion-local-pinned-items-v1";
const searchCacheKey = "zunion-local-search-cache-v1";
const partiesKey = "zunion-local-parties-v1";
const sidebarOpenKey = "zunion-sidebar-open-v1";
const onFieldOptions = ["أحمد", "رضا", "سامح"];
const machineOptions = ["تاجيما 2015", "تاجيما 2007", "الجلوبال", "swf", "تاجيما 2005", "فيا الي جوا", "فيا الي برا"];

type MachineRecord = { id: string; name: string; position: number; active: boolean };

type Party = { id: string; name: string; position: number; active: boolean };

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

type WorkerRecord = { id: string; name: string; active: boolean; department: string; card_id: string; phone: string };

function workerDepartmentLabel(department: string): string {
  return WORKER_DEPARTMENT_LABELS[department] ?? department;
}

function queueWorkerDepartment(queue?: string): string {
  if (queue === "worker") return "operation";
  // The page is keyed "finish" but workers are stored under "finishing".
  if (queue === "finish") return "finishing";
  if (queue === "sewing" || queue === "printing") return queue;
  return "";
}

type PermissionOverride = { allow: PermissionKey[]; deny: PermissionKey[] };
type ManagedUser = {
  id: string;
  username: string;
  fullName: string;
  email: string;
  role: string;
  password: string;
  status: "active" | "inactive";
  mustChangePassword: boolean;
  permissionOverrides: PermissionOverride;
  createdAt: string;
  lastLoginAt?: string;
};
type ManagedRole = {
  id: string;
  name: string;
  description: string;
  status: "active" | "inactive";
  permissions: PermissionKey[];
  isSystemRole: boolean;
  createdAt: string;
  updatedAt: string;
};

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

const localUsers: Record<string, { fullName: string; role: Role; password: string; email: string; mustChangePassword: boolean }> = {
  mahmoud: { fullName: "Mahmoud", role: "Master", password: "1234", email: "mahmoud@zunion.local", mustChangePassword: false },
  reda: { fullName: "Reda", role: "Master", password: "1234", email: "reda@zunion.local", mustChangePassword: false },
  hassan: { fullName: "Hassan", role: "Master", password: "1234", email: "hassan@zunion.local", mustChangePassword: false },
  omar: { fullName: "Omar", role: "Operator", password: "1234", email: "omar@zunion.local", mustChangePassword: false },
  youssef: { fullName: "Youssef", role: "Operator", password: "1234", email: "youssef@zunion.local", mustChangePassword: false },
  khalifa: { fullName: "Khalifa", role: "Operator", password: "1234", email: "khalifa@zunion.local", mustChangePassword: false },
  "opr 1": { fullName: "Opr 1", role: "Operator", password: "1234", email: "opr1@zunion.local", mustChangePassword: false },
  "opr 2": { fullName: "Opr 2", role: "Operator", password: "1234", email: "opr2@zunion.local", mustChangePassword: false },
  "opr 3": { fullName: "Opr 3", role: "Operator", password: "1234", email: "opr3@zunion.local", mustChangePassword: false },
  "supervisor 1": { fullName: "Supervisor 1", role: "Supervisor", password: "1234", email: "supervisor1@zunion.local", mustChangePassword: false },
  "supervisor 2": { fullName: "Supervisor 2", role: "Supervisor", password: "1234", email: "supervisor2@zunion.local", mustChangePassword: false },
  "supervisor 3": { fullName: "Supervisor 3", role: "Supervisor", password: "1234", email: "supervisor3@zunion.local", mustChangePassword: false },
  "finishing 1": { fullName: "Finishing 1", role: "Finishing", password: "1234", email: "finishing1@zunion.local", mustChangePassword: false },
  "finishing 2": { fullName: "Finishing 2", role: "Finishing", password: "1234", email: "finishing2@zunion.local", mustChangePassword: false },
};

function seedRoles(): ManagedRole[] {
  const now = new Date().toISOString();
  return Object.entries(roleDefaultPermissions).map(([name, permissions]) => ({
    id: name,
    name,
    description: name === "Master" ? "دور إداري كامل ومحمي" : "",
    status: "active",
    permissions,
    isSystemRole: ["Master", "Operator", "Supervisor", "Finishing", "Helper", "Worker", "Finish", "Design"].includes(name),
    createdAt: now,
    updatedAt: now,
  }));
}

function seedManagedUsers(): ManagedUser[] {
  const now = new Date().toISOString();
  return Object.entries(localUsers).map(([username, user]) => ({
    id: `user-${username}`,
    username,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    password: user.password,
    status: "active",
    mustChangePassword: user.mustChangePassword,
    permissionOverrides: { allow: [], deny: [] },
    createdAt: now,
  }));
}

function loadManagedRoles(): ManagedRole[] {
  try {
    const saved = JSON.parse(localStorage.getItem(managedRolesKey) || "[]") as ManagedRole[];
    const byName = new Map(seedRoles().map((role) => [role.name.toLowerCase(), role]));
    for (const role of saved) {
      const seed = byName.get(role.name.toLowerCase());
      const isSystem = seed?.isSystemRole ?? false;
      byName.set(role.name.toLowerCase(), {
        ...seed,
        ...role,
        permissions: isSystem ? [...(seed?.permissions ?? [])] : role.permissions,
      });
    }
    return Array.from(byName.values());
  } catch {
    localStorage.removeItem(managedRolesKey);
    return seedRoles();
  }
}

function saveManagedRoles(roles: ManagedRole[]) {
  localStorage.setItem(managedRolesKey, JSON.stringify(roles));
}

function loadManagedUsers(): ManagedUser[] {
  try {
    const saved = JSON.parse(localStorage.getItem(managedUsersKey) || "[]") as ManagedUser[];
    const byUsername = new Map(seedManagedUsers().map((user) => [user.username, user]));
    for (const user of saved) byUsername.set(user.username, { ...user, permissionOverrides: user.permissionOverrides || { allow: [], deny: [] } });
    return Array.from(byUsername.values());
  } catch {
    localStorage.removeItem(managedUsersKey);
    return seedManagedUsers();
  }
}

function saveManagedUsers(users: ManagedUser[]) {
  localStorage.setItem(managedUsersKey, JSON.stringify(users));
}

function loadLocalPasswords(): Record<string, { password: string; mustChangePassword: boolean }> {
  try {
    return JSON.parse(localStorage.getItem(localPasswordsKey) || "{}") as Record<string, { password: string; mustChangePassword: boolean }>;
  } catch {
    localStorage.removeItem(localPasswordsKey);
    return {};
  }
}

function getLocalUser(username: string) {
  const managed = loadManagedUsers().find((user) => user.username === username);
  if (managed) return {
    fullName: managed.fullName,
    role: managed.role as Role,
    password: managed.password,
    email: managed.email,
    mustChangePassword: false,
    status: managed.status,
  };
  const base = localUsers[username];
  if (!base) return null;
  const saved = loadLocalPasswords()[username];
  return {
    ...base,
    password: saved?.password || base.password,
    mustChangePassword: false,
  };
}

function saveLocalPassword(username: string, password: string) {
  const current = loadLocalPasswords();
  localStorage.setItem(localPasswordsKey, JSON.stringify({
    ...current,
    [username]: { password, mustChangePassword: false },
  }));
  const users = loadManagedUsers();
  saveManagedUsers(users.map((user) => user.username === username ? { ...user, password, mustChangePassword: false } : user));
}

function loadResetCode(): { email: string; code: string; expiresAt: number } | null {
  try {
    return JSON.parse(localStorage.getItem(resetCodeKey) || "null") as { email: string; code: string; expiresAt: number } | null;
  } catch {
    return null;
  }
}

function localUsernameByEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  for (const user of loadManagedUsers()) {
    if (user.email.toLowerCase() === normalized || user.username.toLowerCase() === normalized || `${user.username}@zunion.local`.toLowerCase() === normalized) return user.username;
  }
  for (const username of Object.keys(localUsers)) {
    const user = localUsers[username];
    if (user.email.toLowerCase() === normalized || username.toLowerCase() === normalized || `${username}@zunion.local`.toLowerCase() === normalized) return username;
  }
  return null;
}

function resolvePermissionsForSession(session: Session | null, roles = loadManagedRoles(), users = loadManagedUsers()): Set<PermissionKey> {
  if (!session) return new Set();
  if (Array.isArray(session.permissions)) return new Set(session.permissions);
  if (useServerAuth) return new Set();
  if (session.role === "Master") return new Set(allPermissionKeys);
  const user = users.find((item) => item.username === session.username);
  const roleName = user?.role || session.role;
  const role = roles.find((item) => item.name === roleName && item.status === "active");
  const permissions = new Set<PermissionKey>(role?.permissions || roleDefaultPermissions[roleName] || []);
  for (const key of user?.permissionOverrides?.allow || []) permissions.add(key);
  for (const key of user?.permissionOverrides?.deny || []) permissions.delete(key);
  return permissions;
}

function hasPermission(session: Session | null, key: PermissionKey) {
  return resolvePermissionsForSession(session).has(key);
}

const routePermissions: Partial<Record<View, PermissionKey>> = {
  dashboard: "dashboard.view",
  orders: "orders.view",
  new: "orders.create",
  editOrder: "orders.view",
  drafts: "orders.create",
  draftEdit: "orders.create",
  addCustomer: "customers.create",
  addProduct: "products.create",
  products: "products.view",
  search: "orders.view",
  worker: "operation.view",
  print: "operation.view",
  sewing: "operation.view",
  archive: "operation.view",
  machineDist: "operation.view",
  finish: "finishing.view",
  customers: "customers.view",
  customerAccounts: "customers.view",
  customerLedger: "customers.view",
  finance: "dailyAccounts.view",
  reports: "reports.view",
  import: "import.export",
  attendance: "import.export",
  audit: "audit.view",
  settings: "settings.view",
  alerts: "orders.view",
  purchases: "purchases.view",
  stock: "stock.view",
};

/** Purchases/stock-only roles (any name): the server refuses everything else, so do not even ask for it. */
function limitedToSectionsOnly(session: Session | null) {
  const any = (prefix: string) => allPermissionKeys.some((key) => key.startsWith(prefix) && hasPermission(session, key));
  const data: PermissionKey[] = ["orders.view", "orders.open", "orders.openFinishing", "orders.create", "operation.view", "finishing.view", "customers.view", "dailyAccounts.view", "salaries.view", "reports.view", "users.view", "roles.view", "audit.view"];
  return (any("purchases.") || any("stock.")) && !data.some((key) => hasPermission(session, key));
}

function canAccessView(session: Session | null, view: View) {
  // Opening one order from the production screens needs only «orders.open»; the full orders list still needs «orders.view».
  if (view === "editOrder") return hasPermission(session, "orders.view") || hasPermission(session, "orders.open") || hasPermission(session, "orders.openFinishing");
  const key = routePermissions[view];
  return !key || hasPermission(session, key);
}

function firstAllowedView(session: Session | null): View {
  for (const view of knownViews) {
    if (canAccessView(session, view)) return view;
  }
  return "dashboard";
}

const workflowStages: WorkflowStage[] = ["أوردر جديد", "يروح للتشغيل", "التشغيل", "يروح للتشطيب", "التشطيب", "الشغل جاهز", "تم التسليم"];
const statuses: OrderStatus[] = ["جديد", "في التشغيل", "في التشطيب", "جاهز", "تم التسليم", "مشكلة جودة", "متأخر"];
const paymentMethods = [
  { value: "cash", label: "نقدي" },
  { value: "bank_transfer", label: "تحويل بنكي" },
  { value: "instapay", label: "إنستاباي" },
  { value: "wallet", label: "محفظة إلكترونية" },
  { value: "deferred", label: "آجل" },
  { value: "other", label: "أخرى" },
] as const;
const materialStatusOptions = [
  { value: "available", label: "متوفرة" },
  { value: "unavailable", label: "غير متوفرة" },
] as const;
const workStageLabels: Record<WorkStage, string> = {
  new: "أوردر جديد",
  operation: "التشغيل",
  finishing: "التشطيب",
  completed: "مكتمل",
  cancelled: "ملغي",
};
const workStageOptions = Object.keys(workStageLabels) as WorkStage[];

function normalizeWorkStage(value: unknown): WorkStage {
  const raw = String(value ?? "").trim();
  const normalized = raw.toLowerCase();
  if (["new", "operation", "finishing", "completed", "cancelled"].includes(normalized)) return normalized as WorkStage;
  if (["NEW"].includes(raw) || raw === "أوردر جديد" || raw === "جديد") return "new";
  if (["SENT_TO_WORKER", "WORKER_STARTED", "WORKER_DONE"].includes(raw) || raw === "تشغيل" || raw === "التشغيل" || raw === "يروح للتشغيل" || raw === "في التشغيل") return "operation";
  if (["SENT_TO_FINISH", "FINISH_STARTED", "FINISH_DONE"].includes(raw) || raw === "تشطيب" || raw === "التشطيب" || raw === "يروح للتشطيب" || raw === "في التشطيب") return "finishing";
  if (["READY", "CUSTOMER_MESSAGED", "DELIVERED"].includes(raw) || raw === "مكتمل" || raw === "تم التسليم" || raw === "الشغل جاهز" || raw === "جاهز") return "completed";
  if (["CANCELLED"].includes(raw) || raw === "ملغي" || raw === "إلغاء" || raw === "الغاء") return "cancelled";
  return "new";
}

function stageLabel(stage: WorkStage) {
  return workStageLabels[stage];
}

function normalizeMaterialsStatus(value: unknown) {
  const raw = String(value ?? "").trim();
  if (raw === "available" || raw === "موجود" || raw === "متوفرة") return "available";
  if (raw === "unavailable" || raw === "غير موجود" || raw === "غير متوفرة") return "unavailable";
  return "";
}

function materialStatusLabel(value: unknown) {
  const normalized = normalizeMaterialsStatus(value);
  if (normalized === "available") return "متوفرة";
  if (normalized === "unavailable") return "غير متوفرة";
  return "—";
}

function orderStatusLabel(order: { draft?: boolean; order_status: OrderStatus }) {
  if (order.draft) return "مسودة";
  return order.order_status;
}

function stageToStatus(stage: WorkStage): OrderStatus {
  if (stage === "operation") return "في التشغيل";
  if (stage === "finishing") return "في التشطيب";
  if (stage === "completed") return "تم التسليم";
  if (stage === "cancelled") return "متأخر";
  return "جديد";
}

function createId() {
  return globalThis.crypto?.randomUUID?.() ?? `order-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function partyPrefix(value: string) {
  const normalized = value.trim();
  if (normalized.includes("أحمد") || normalized.includes("احمد")) return "A";
  if (normalized.includes("حسن")) return "H";
  if (normalized.includes("خليفة")) return "K";
  return "C";
}

function nextCustomerCode(customers: Customer[], party: string) {
  const prefix = partyPrefix(party);
  const next = customers
    .map((customer) => customer.client_code)
    .filter((code) => code.startsWith(`${prefix}-`))
    .map((code) => Number(code.split("-")[1] || 0))
    .reduce((max, value) => Math.max(max, Number.isFinite(value) ? value : 0), 0) + 1;
  return `${prefix}-${String(next).padStart(4, "0")}`;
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

function loadAudit(): AuditEntry[] {
  try {
    return JSON.parse(localStorage.getItem(auditKey) || "[]") as AuditEntry[];
  } catch {
    try {
      localStorage.removeItem(auditKey);
    } catch {
      // Ignore storage access errors.
    }
    return [];
  }
}

function compactAuditValue(value: unknown, depth = 0): unknown {
  if (value === null || typeof value !== "object") {
    return typeof value === "string" && (value.startsWith("data:") || value.startsWith("blob:")) ? "" : value;
  }
  if (depth > 4) return value;
  if (Array.isArray(value)) return value.slice(0, 30).map((item) => compactAuditValue(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string" && (entry.startsWith("data:") || entry.startsWith("blob:"))) {
      out[key] = "";
      continue;
    }
    out[key] = compactAuditValue(entry, depth + 1);
  }
  return out;
}

const maxAuditEntries = 200;
const maxAuditBytes = 500 * 1024;

function addAudit(session: Session | null, action: string, entityType: string, entityId?: string, oldValue?: unknown, newValue?: unknown) {
  const entry: AuditEntry = {
    id: createId(),
    user_email: session?.email || "local",
    user_role: session?.role || "Master",
    action,
    entity_type: entityType,
    entity_id: entityId,
    old_value: oldValue === undefined ? undefined : compactAuditValue(oldValue),
    new_value: newValue === undefined ? undefined : compactAuditValue(newValue),
    created_at: new Date().toISOString(),
  };
  const next = [entry, ...loadAudit()].slice(0, maxAuditEntries);
  try {
    localStorage.setItem(auditKey, JSON.stringify(next));
  } catch {
    // Quota exceeded: drop oldest entries until it fits; never throw.
    try {
      const trimmed = next.slice(0, Math.max(1, Math.floor(next.length / 2)));
      while (trimmed.length > 1 && JSON.stringify(trimmed).length > maxAuditBytes) trimmed.pop();
      localStorage.setItem(auditKey, JSON.stringify(trimmed));
    } catch {
      try {
        const minimal = [entry];
        while (minimal.length > 1 && JSON.stringify(minimal).length > maxAuditBytes) minimal.pop();
        localStorage.setItem(auditKey, JSON.stringify(minimal));
      } catch {
        try {
          localStorage.removeItem(auditKey);
        } catch {
          // Storage completely unavailable; audit is best-effort only.
        }
      }
    }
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

type RecentOrderEntry = { order_number: string; client_name: string; created_at: string };
type RecentCustomerEntry = { code: string; name: string; created_at: string };
type PinnedItem = { kind: "order" | "customer" | "product" | "user"; id: string; title: string; subtitle?: string; created_at: string };

function loadRecentSearches(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(recentSearchesKey) || "[]") as string[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
function addRecentSearch(query: string) {
  const clean = query.trim();
  if (!clean) return;
  const next = [clean, ...loadRecentSearches().filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
  try {
    localStorage.setItem(recentSearchesKey, JSON.stringify(next));
  } catch {
    // Best-effort.
  }
}
function loadRecentOrders(): RecentOrderEntry[] {
  try {
    return JSON.parse(localStorage.getItem(recentOrdersKey) || "[]") as RecentOrderEntry[];
  } catch {
    return [];
  }
}
function addRecentOrder(entry: RecentOrderEntry) {
  const next = [entry, ...loadRecentOrders().filter((item) => item.order_number !== entry.order_number)].slice(0, 6);
  try {
    localStorage.setItem(recentOrdersKey, JSON.stringify(next));
  } catch {
    // Best-effort.
  }
}
function loadRecentCustomers(): RecentCustomerEntry[] {
  try {
    return JSON.parse(localStorage.getItem(recentCustomersKey) || "[]") as RecentCustomerEntry[];
  } catch {
    return [];
  }
}
function addRecentCustomer(entry: RecentCustomerEntry) {
  const next = [entry, ...loadRecentCustomers().filter((item) => item.code !== entry.code)].slice(0, 6);
  try {
    localStorage.setItem(recentCustomersKey, JSON.stringify(next));
  } catch {
    // Best-effort.
  }
}
function loadPinnedItems(): PinnedItem[] {
  try {
    const list = JSON.parse(localStorage.getItem(pinnedItemsKey) || "[]") as PinnedItem[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
function savePinnedItems(items: PinnedItem[]) {
  try {
    localStorage.setItem(pinnedItemsKey, JSON.stringify(items.slice(0, 20)));
  } catch {
    // Best-effort.
  }
}
function togglePinnedItem(item: Omit<PinnedItem, "created_at">): boolean {
  const current = loadPinnedItems();
  const exists = current.some((pinned) => pinned.kind === item.kind && pinned.id === item.id);
  if (exists) savePinnedItems(current.filter((pinned) => !(pinned.kind === item.kind && pinned.id === item.id)));
  else savePinnedItems([{ ...item, created_at: new Date().toISOString() }, ...current]);
  return !exists;
}
function searchCacheGet(query: string): { orders: unknown[]; customers: unknown[]; products: unknown[]; users: unknown[] } | null {
  try {
    const cache = JSON.parse(localStorage.getItem(searchCacheKey) || "{}") as Record<string, { at: number; data: unknown }>;
    const hit = cache[query.toLowerCase()];
    if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.data as never;
    return null;
  } catch {
    return null;
  }
}
function searchCacheSet(query: string, data: unknown) {
  try {
    const cache = JSON.parse(localStorage.getItem(searchCacheKey) || "{}") as Record<string, { at: number; data: unknown }>;
    cache[query.toLowerCase()] = { at: Date.now(), data };
    localStorage.setItem(searchCacheKey, JSON.stringify(Object.fromEntries(Object.entries(cache).slice(-50))));
  } catch {
    localStorage.removeItem(searchCacheKey);
  }
}

function escapeHtml(value: unknown) {
  return normalizeDigitsToEnglish(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#039;" }[char] || char));}

function isEmailValue(value: unknown) {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function EmailText({ email, mode = "truncate", className = "", showTooltip = true }: { email?: string | null; mode?: "truncate" | "wrap"; className?: string; showTooltip?: boolean }) {
  const value = String(email || "").trim();
  return (
    <span className={`email-text ${mode === "wrap" ? "email-text--wrap" : ""} ${className}`.trim()} title={showTooltip ? value : undefined}>
      {value || "—"}
    </span>
  );
}

function printableCell(value: unknown) {
  const escaped = escapeHtml(value);
  return isEmailValue(value) ? `<span class="email-text">${escaped}</span>` : escaped;
}

const clipboardImageTypes = ["image/png", "image/jpeg", "image/webp"];

function safeClipboardFileName(type: string) {
  const extension = type.includes("jpeg") ? "jpg" : type.includes("webp") ? "webp" : "png";
  const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  return `clipboard-image-${stamp}.${extension}`;
}

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("حدث خطأ أثناء لصق الصورة"));
    reader.readAsDataURL(file);
  });
}

const maxImageDimension = 1280;
const maxImageBytes = 2 * 1024 * 1024;
const maxImageBytesMessage = "حجم الصورة كبير جداً. الحد الأقصى 2 ميجابايت بعد الضغط.";

async function compressImageFile(file: Blob, name: string): Promise<Blob> {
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

async function readClipboardImageFile() {
  if (!navigator.clipboard?.read) throw new Error("متصفحك لا يدعم لصق الصور من الحافظة");
  try {
    const clipboardItems = await navigator.clipboard.read();
    for (const item of clipboardItems) {
      const imageType = item.types.find((type) => clipboardImageTypes.includes(type));
      if (imageType) {
        const blob = await item.getType(imageType);
        return new File([blob], safeClipboardFileName(imageType), { type: imageType });
      }
    }
    throw new Error("لا توجد صورة في الحافظة");
  } catch (error) {
    if (error instanceof Error && ["لا توجد صورة في الحافظة", "متصفحك لا يدعم لصق الصور من الحافظة"].includes(error.message)) throw error;
    if (error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError")) {
      throw new Error("تعذر الوصول إلى الحافظة. اسمح للموقع بقراءة الحافظة ثم حاول مرة أخرى");
    }
    throw new Error("حدث خطأ أثناء لصق الصورة");
  }
}

function printDocument(title: string, body: string, session?: Session | null, orientation: "portrait" | "landscape" = "portrait") {
  const popup = window.open("", "_blank", "width=1100,height=780");
  const printedAt = formatDateTimeEnglish(new Date());
  const user = session?.fullName || session?.username || session?.email || "";
  const userHtml = isEmailValue(user) ? printableCell(user) : escapeHtml(user);
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8" /><title>${escapeHtml(title)}</title>
    <style>
      @page{size:${orientation};margin:12mm}
      body{font-family:Tahoma,Arial,sans-serif;color:#111827;margin:0;direction:rtl}
      .print-head{display:flex;align-items:center;justify-content:space-between;border-bottom:3px solid #ed1c24;padding-bottom:12px;margin-bottom:16px}
      .print-head img{width:190px;height:auto;object-fit:contain}
      h1{margin:0;color:#111827;font-size:24px}.meta{color:#4b5563;font-size:12px;margin-top:6px}
      table{width:100%;border-collapse:collapse;font-size:12px;table-layout:fixed}thead{display:table-header-group}tr{break-inside:avoid}
      th,td{border:1px solid #d1d5db;padding:7px;text-align:right;vertical-align:top}th{background:#f8fafc;color:#111827;font-weight:800}td,.record-value{color:#ed1c24}
      .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.box{border:1px solid #d1d5db;border-radius:6px;padding:9px;break-inside:avoid}
      .box strong{display:block;color:#111827;font-size:12px;margin-bottom:4px}.section-title{color:#111827;margin:18px 0 8px}
      .email-text{display:block;width:100%;max-width:100%;white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere;word-break:break-word;direction:ltr;text-align:left}
      .toolbar{margin-bottom:12px}.toolbar button{background:#ED1525;color:white;border:0;border-radius:7px;padding:10px 18px;font-weight:800}
      @media print{.toolbar{display:none}}
    </style></head><body><div class="toolbar"><button onclick="window.print()">طباعة</button></div>
    <div class="print-head"><div><h1>${escapeHtml(title)}</h1><div class="meta">نظام Zunion لإدارة الأوردرات</div><div class="meta">تاريخ الطباعة: ${escapeHtml(printedAt)}${user ? ` - المستخدم: ${userHtml}` : ""}</div></div><img src="/zunion-logo.png" /></div>${body}</body></html>`;
  if (!popup) {
    window.print();
    return;
  }
  popup.document.write(html);
  popup.document.close();
  popup.focus();
  setTimeout(() => popup.print(), 250);
}

function printableTable(headers: string[], rows: Array<Array<unknown>>) {
  if (!rows.length) return `<p>لا توجد بيانات للطباعة</p>`;
  return `<table><thead><tr>${headers.map((head) => `<th>${escapeHtml(head)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${printableCell(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}

function printableRecord(fields: Array<[string, unknown]>) {
  return `<div class="grid">${fields.map(([label, value]) => `<div class="box"><strong>${escapeHtml(label)}</strong><span class="record-value">${printableCell(value)}</span></div>`).join("")}</div>`;
}

/**
 * The app's canonical base URL. Prefer the configured production URL so a QR code
 * generated on localhost or a preview build still points at production; fall back
 * to the current origin when it is not configured.
 */
function appBaseUrl() {
  const configured = String(import.meta.env.VITE_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "");
  return configured || window.location.origin;
}

/**
 * A stable, shareable link to an order's read-only details that opens WITHOUT a
 * sign-in — the server-rendered public page at /api/orders/:id/qr — so scanning
 * the label on a phone shows the order immediately. The link is keyed by the
 * order's immutable database id (an unguessable UUID that acts as a capability
 * token), carries no financial data, and the page itself links into the system
 * for staff who are logged in. It never changes when the order is edited.
 */
function orderQrUrl(order: Order) {
  const id = order.id || "";
  return /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(id)
    ? `${appBaseUrl()}/api/orders/${encodeURIComponent(id)}/qr`
    : "";
}

/** Render an order's QR link to a scannable PNG data URL for download/printing. */
async function orderQrPng(order: Order, size = 512): Promise<string> {
  const url = orderQrUrl(order);
  if (!url) return "";
  return QRCode.toDataURL(url, { width: size, margin: 2, errorCorrectionLevel: "M" });
}

/** Download an order's QR code as a PNG named after the order number. */
async function downloadOrderQr(order: Order) {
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

function QrImage({ text, size = 72, className }: { text: string; size?: number; className?: string }) {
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

function printOrderDocument(order: Order, _session?: Session | null) {
  void printOrderClean(order);
}

async function printableImageSource(url: string): Promise<string> {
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

async function printOrderFromForm(order: Order, _knownOrders: Order[]) {
  await printOrderClean(order);
}

/** Format a date value as DD/MM/YYYY (no time), preserving a usable fallback. */
function labelDate(value: unknown): string {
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


/** Print the order and its operating methods on A4 paper. */
async function printOrderClean(order: Order) {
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
          const {readStitches} = await import("./lib/stitchOcr");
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

async function printFinishingLabel(id: string) {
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

function orderPrintDate(order: Order) {
  const date = order.created_at || order.delivery_date;
  if (!date) return "—";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return normalizeDigitsToEnglish(date);
  return formatDateTimeCairo(date);
}

const arabicColumns: Partial<Record<keyof Order, string>> = {
  id: "ID",
  created_by: "بواسطة",
  order_number: "رقم الأوردر",
  source_person: "الطرف",
  client_name: "اسم العميل",
  client_code: "كود العميل",
  phone: "رقم التليفون",
  delivery_date: "تاريخ التسليم",
  price: "السعر",
  quantity: "العدد",
  total: "الإجمالي",
  paid: "المدفوع",
  remaining: "باقي الحساب",
  old_balance: "حساب قديم",
  net_balance: "صافي حساب العميل",
  order_type: "النوع",
  materialsStatus: "الخامات",
  details: "تفاصيل",
  logo_place: "مكان اللوجو",
  items: "المنتجات",
  logo_status: "اللوجو",
  logo_image_url: "رابط اللوجو",
  work_order_image_url: "أمر الشغل",
  quality_notes: "الجودة",
  damaged_pieces: "قطعة مقطوعة",
  operation_status: "التشغيل",
  finishing_status: "التشطيب",
  production_notes: "ملاحظات التشغيل",
  finishing_notes: "ملاحظات التشطيب",
  order_status: "الحالة",
  workStage: "مرحلة الشغل",
  workflow_stage: "مرحلة الشغل",
  client_message: "الرسالة",
  notes: "ملاحظات",
  internal_notes: "ملاحظات داخلية",
  created_at: "تاريخ الإنشاء",
  updated_at: "آخر تعديل",
};

const emptyOrder: Order = {
  id: "",
  created_by: "",
  order_number: "",
  source_person: "",
  source_party_id: "",
  client_name: "",
  client_code: "",
  phone: "",
  delivery_date: "",
  price: 0,
  quantity: 0,
  total: 0,
  paid: 0,
  remaining: 0,
  old_balance: 0,
  net_balance: 0,
  order_type: "",
  productId: "",
  productName: "",
  color: "",
  logoName: "",
  paymentMethod: "cash",
  customPaymentMethod: "",
  customParty: "",
  materialsStatus: "",
  machineName: "",
  worker_name: "",
  sewing_worker: "",
  sewing_status: "",
  printing_worker: "",
  printing_status: "",
  finishing_worker: "",
  operationMethods: [""],
  operationItems: [{ method: "", logoImage: "", workOrderImage: "" }],
  logoFileName: "",
  workOrderFileName: "",
  details: "",
  draft: false,
  logo_place: "",
  items: [],
  logo_status: "غير موجود",
  logo_image_url: "",
  work_order_image_url: "",
  quality_notes: "",
  damaged_pieces: 0,
  operation_status: "لم يبدأ",
  finishing_status: "لم يبدأ",
  production_notes: "",
  finishing_notes: "",
  order_status: "جديد",
  workStage: "new",
  workflow_stage: "أوردر جديد",
  client_message: "",
  notes: "",
  internal_notes: "",
  created_at: "",
  updated_at: "",
  completedAt: "",
};

const demoOrders: Order[] = [];

function isoOffset(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

// Calendar dates (delivery date) are plain YYYY-MM-DD strings. Older API responses
// and cached rows may carry a full ISO timestamp; keep only the date part.
function dateOnly(value: unknown): string {
  const match = normalizeDigitsToEnglish(value).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : "";
}

function calculate(order: Order): Order {
  const workStage = normalizeWorkStage(order.workStage ?? order.workflow_stage ?? order.order_status);
  const materialsStatus = normalizeMaterialsStatus(order.materialsStatus);
  const items = (order.items || []).map((item) => ({ ...item, total: Number(item.quantity || 0) * Number(item.price || 0) }));
  const lineTotal = items.reduce((sum, item) => sum + item.total, 0);
  const total = lineTotal || Number(order.price || 0) * Number(order.quantity || 0);
  const remaining = total - Number(order.paid || 0);
  return { ...order, materialsStatus, workStage, workflow_stage: stageLabel(workStage) as WorkflowStage, items, total, remaining, net_balance: remaining + Number(order.old_balance || 0) };
}

function normalizeProduct(product: Product): Product {
  const defaultQuantity = Math.max(1, Number(product.defaultQuantity ?? 1) || 1);
  const hasSavedPrice = product.defaultPrice !== undefined && product.defaultPrice !== null || product.price !== undefined && product.price !== null;
  const defaultPrice = hasSavedPrice ? Math.max(0, Number(product.defaultPrice ?? product.price ?? 0) || 0) : undefined;
  const status = product.status ?? (product.active === false ? "inactive" : "active");
  return {
    ...product,
    name: product.name || "",
    details: product.details || "",
    price: defaultPrice,
    active: status === "active",
    status,
    logoPlacement: product.logoPlacement || "",
    defaultQuantity,
    defaultPrice,
    defaultTotal: defaultPrice === undefined ? undefined : defaultQuantity * defaultPrice,
    quality: product.quality || "",
    productImage: product.productImage || "",
    logoImage: product.logoImage || "",
    productImageName: product.productImageName || "",
    logoImageName: product.logoImageName || "",
    operationMethods: product.operationMethods || [],
  };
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

const authRejectedEvent = "zunion-auth-rejected";

async function backendJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    credentials: "include",
    headers: options.body instanceof FormData ? undefined : { "Content-Type": "application/json", ...options.headers },
    ...options,
  });
  if (!response.ok) {
    if ((response.status === 401 || response.status === 403) && !path.startsWith("/api/auth/")) window.dispatchEvent(new Event(authRejectedEvent));
    const raw = await response.text();
    let message = response.statusText;
    try {
      const body = raw ? JSON.parse(raw) as { message?: string; error?: string } : {};
      message = body.message || body.error || message;
    } catch {
      message = raw || message;
    }
    throw Object.assign(new Error(message), { status: response.status });
  }
  return response.json() as Promise<T>;
}

function orderStatusFromApi(status: unknown, workStage: unknown): OrderStatus {
  const raw = String(status ?? "").trim();
  if (raw === "DELIVERED" || raw === "CUSTOMER_MESSAGED") return "تم التسليم";
  if (raw === "READY") return "جاهز";
  if (raw === "FINISH_STARTED" || raw === "FINISH_DONE" || normalizeWorkStage(workStage) === "finishing") return "في التشطيب";
  if (raw === "SENT_TO_WORKER" || raw === "WORKER_STARTED" || raw === "WORKER_DONE" || normalizeWorkStage(workStage) === "operation") return "في التشغيل";
  return stageToStatus(normalizeWorkStage(workStage));
}

function apiStatusFromOrder(order: Order) {
  if (order.workStage === "cancelled") return "CANCELLED";
  if (order.order_status === "تم التسليم") return "DELIVERED";
  if (order.order_status === "جاهز" || order.workStage === "completed") return "READY";
  if (order.workStage === "finishing" && order.finishing_status !== "تم" && order.operation_status === "تم") return "WORKER_DONE";
  if (order.workStage === "finishing") return order.finishing_status === "تم" ? "FINISH_DONE" : "SENT_TO_FINISH";
  if (order.workStage === "operation") return order.operation_status === "تم" ? "WORKER_DONE" : "SENT_TO_WORKER";
  return "NEW";
}

function orderFromApi(row: Record<string, unknown>): Order {
  const workStage = normalizeWorkStage(row.work_stage ?? row.workStage ?? row.status);
  const order = calculate({
    ...emptyOrder,
    id: String(row.id ?? createId()),
    customer_id: String(row.customer_id ?? ""),
    created_by: String(row.created_by ?? row.added_by ?? ""),
    order_number: String(row.order_number ?? ""),
    source_person: String(row.source_party ?? row.party ?? ""),
    source_party_id: String(row.source_party_id ?? ""),
    client_name: String(row.customer_name_snapshot ?? row.customer_name ?? ""),
    client_code: String(row.customer_code_snapshot ?? ""),
    phone: String(row.phone_snapshot ?? row.phone ?? ""),
    delivery_date: dateOnly(row.delivery_date),
    price: Number(row.price ?? 0),
    quantity: Number(row.quantity ?? row.pieces_count ?? 1),
    total: Number(row.total ?? 0),
    paid: Number(row.paid ?? 0),
    old_balance: Number(row.old_account ?? row.old_balance ?? 0),
    order_type: String(row.type ?? ""),
    productId: String(row.product_id ?? ""),
    productName: String(row.product_name_snapshot ?? row.type ?? row.service_type ?? ""),
    color: String(row.color ?? ""),
    logoName: String(row.logo_name ?? ""),
    paymentMethod: String(row.payment_method ?? "cash"),
    customPaymentMethod: String(row.custom_payment_method ?? ""),
    materialsStatus: normalizeMaterialsStatus(row.materials_status),
    machineName: String(row.machine_name ?? ""),
    worker_name: String(row.worker_name ?? ""),
    sewing_worker: String(row.sewing_worker ?? ""),
    sewing_status: String(row.sewing_status ?? ""),
    printing_worker: String(row.printing_worker ?? ""),
    printing_status: String(row.printing_status ?? ""),
    finishing_worker: String(row.finishing_worker ?? ""),
    operationWorkers: (() => {
      const workers = Array.isArray(row.operation_workers) ? row.operation_workers : (() => {
        try {
          const parsed = JSON.parse(String(row.operation_workers ?? "[]")) as unknown[];
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      })();
      return workers.map(String).filter((name) => name.trim().length > 0);
    })(),
    operationSupervisors: (() => {
      const supervisors = Array.isArray(row.operation_supervisors) ? row.operation_supervisors : (() => {
        try {
          const parsed = JSON.parse(String(row.operation_supervisors ?? "[]")) as unknown[];
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      })();
      return supervisors.map(String).filter((name) => name.trim().length > 0);
    })(),
    operationMethods: Array.isArray(row.operation_methods) ? row.operation_methods.map(String) : (() => {
      try {
        const parsed = JSON.parse(String(row.operation_methods ?? "[]")) as unknown[];
        return Array.isArray(parsed) ? parsed.map(String) : [""];
      } catch {
        return [""];
      }
    })(),
    logo_place: String(row.logo_place ?? row.logo_status ?? ""),
    logo_status: String(row.logo_status ?? ""),
    quality_notes: String(row.quality_notes ?? ""),
    damaged_pieces: Number(row.damaged_pieces ?? 0),
    operation_status: normalizedOperationStatus(row.operation_status ?? row.status),
    finishing_status: normalizedFinishingStatus(String(row.finishing_status ?? "").trim() || String(row.status ?? "")),
    production_notes: String(row.production_notes ?? ""),
    finishing_notes: String(row.finishing_notes ?? ""),
    details: String(row.details ?? ""),
    draft: row.draft === true || row.draft === 1 || row.draft === "true" || row.draft === "1",
    order_status: orderStatusFromApi(row.status ?? row.delivery_status, workStage),
    workStage,
    client_message: String(row.message_text ?? row.client_message ?? ""),
    notes: String(row.notes ?? ""),
    created_at: String(row.created_at ?? new Date().toISOString()),
    updated_at: String(row.updated_at ?? row.created_at ?? new Date().toISOString()),
    completedAt: String(row.completed_at ?? ""),
    operationItems: (() => {
      const attachments = Array.isArray(row.operation_attachments) ? row.operation_attachments : (() => {
        try {
          const parsed = JSON.parse(String(row.operation_attachments ?? "[]")) as unknown[];
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      })();
      return (attachments as { method?: unknown; workOrder?: unknown; logo?: unknown; workOrderUrl?: unknown; logoUrl?: unknown; stitches?: unknown; stitchesRead?: unknown }[])
        // Drafts may include deliberately added, still-empty operation cards.
        .filter((item) => item && typeof item === "object")
        .map((item) => ({
          method: String(item.method ?? "").trim(),
          logoImage: String(item.logoUrl ?? ""),
          workOrderImage: String(item.workOrderUrl ?? ""),
          stitches: typeof item.stitches === "number" && item.stitches > 0 ? item.stitches : undefined,
          stitchesRead: item.stitchesRead === true,
        } as OperationItem));
    })(),
    creator_name: String(row.creator_name ?? ""),
    edit_count: Number(row.edit_count ?? 0),
    last_editor_name: String(row.last_editor_name ?? ""),
    last_edited_at: String(row.last_edited_at ?? ""),
  });
  order.apiStatus = String(row.status ?? "");
  order.apiStatusDerived = apiStatusFromOrder(order);
  return order;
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

function customerFromApi(row: Record<string, unknown>): Customer {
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

function productFromApi(row: Record<string, unknown>): Product {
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

function daysUntil(date: string) {
  if (!date) return 9999;
  const today = new Date();
  const target = new Date(`${date}T00:00:00`);
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

function buildAlerts(orders: Order[], includeFinancial = true): Alert[] {
  return orders.flatMap((order) => {
    const alerts: Alert[] = [];
    const diff = daysUntil(order.delivery_date);
    if (diff < 0 && order.order_status !== "تم التسليم") alerts.push({ label: "متأخر", order, tone: "late" });
    if (diff === 0 && order.order_status !== "تم التسليم") alerts.push({ label: "تسليم اليوم", order });
    if (diff === 1 && order.order_status !== "تم التسليم") alerts.push({ label: "تسليم غدا", order });
    if (order.order_status === "جاهز" && !order.client_message.trim()) alerts.push({ label: "جاهز ولم يتم إبلاغ العميل", order });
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

function roleOrders(role: Role, orders: Order[]) {
  if (role === "Operator" || role === "Supervisor" || role === "Worker") return orders.filter((order) => order.workStage === "operation");
  if (role === "Finishing" || role === "Finish") return orders.filter((order) => order.workStage === "finishing");
  return orders;
}

const useServerAuth = import.meta.env.VITE_USE_SERVER_AUTH === "true";
const isLocalHost = ["localhost", "127.0.0.1"].includes(window.location.hostname);

function apiErrorMessage(payload: Record<string, unknown>, fallback: string) {
  return String(payload.error || payload.message || payload.details || fallback);
}

function Login({ onLogin }: { onLogin: (session: Session) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [stayLoggedIn, setStayLoggedIn] = useState(true);
  const [message, setMessage] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetStep, setResetStep] = useState<"email" | "code" | "newPassword" | null>(null);
  const [resetEmail, setResetEmail] = useState("");
  const [resetCodeInput, setResetCodeInput] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  // A ref (not state) so two rapid clicks/Enter presses cannot both pass the guard before React re-renders.
  const loginLock = useRef(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (loginLock.current) return;
    const normalizedUsername = username.trim().toLowerCase();
    if (!normalizedUsername || !password) return setMessage("اكتب اسم المستخدم وكلمة المرور.");
    if (useServerAuth || !isLocalHost) {
      setMessage("");
      loginLock.current = true;
      setLoggingIn(true);
      try {
        const response = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ username: normalizedUsername, password, stayLoggedIn }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(apiErrorMessage(payload, "اسم المستخدم أو كلمة المرور غير صحيحة."));
        const session = { ...(payload.session as Session), mustChangePassword: Boolean(payload.mustChangePassword) };
        localStorage.setItem(sessionKey, JSON.stringify(session));
        addAudit(session, "LOGIN", "auth", undefined, undefined, { username: normalizedUsername, role: session.role });
        onLogin(session);
        return;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "تعذر تسجيل الدخول.");
        loginLock.current = false;
        setLoggingIn(false);
        return;
      }
    }
    const user = getLocalUser(normalizedUsername);
    if (!user || user.status === "inactive" || user.password !== password) return setMessage("اسم المستخدم أو كلمة المرور غير صحيحة.");
    const expiresAt = new Date(Date.now() + (stayLoggedIn ? 14 * 24 : 8) * 60 * 60 * 1000).toISOString();
    const session = { email: user.email, username: normalizedUsername, fullName: user.fullName, role: user.role, loggedInAt: new Date().toISOString(), expiresAt, mustChangePassword: false };
    localStorage.setItem(sessionKey, JSON.stringify(session));
    saveManagedUsers(loadManagedUsers().map((item) => item.username === normalizedUsername ? { ...item, lastLoginAt: new Date().toISOString() } : item));
    addAudit(session, "LOGIN", "auth", undefined, undefined, { username: normalizedUsername, role: user.role });
    onLogin(session);
  }

  async function forgotPassword(event: React.FormEvent) {
    event.preventDefault();
    // The recovery identifier is the username; the code goes to the admin mailbox, never to the user.
    const email = resetEmail.trim().toLowerCase();
    if (!email) return setMessage("اكتب اسم المستخدم أولا.");
    if (useServerAuth || !isLocalHost) {
      try {
        setMessage("جار إرسال كود التحقق إلى بريد المسؤول...");
        const response = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: email }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(apiErrorMessage(payload, "تعذر إرسال كود التحقق حالياً"));
        setResetStep("code");
        setResetCodeInput("");
        setMessage(payload.devCode ? `كود التحقق التجريبي: ${payload.devCode}` : "تم بحمد الله إرسال كود التحقق إلى بريد المسؤول. اطلب الكود من المسؤول وأدخله هنا. الكود صالح لمدة 10 دقائق.");
        return;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "تعذر إرسال كود التحقق حالياً");
        return;
      }
    }
    const localUsername = getLocalUser(email) ? email : localUsernameByEmail(email);
    if (!localUsername) {
      setResetStep("code");
      setResetCodeInput("");
      setMessage("تم بحمد الله إرسال كود التحقق إلى بريد المسؤول. اطلب الكود من المسؤول وأدخله هنا. الكود صالح لمدة 10 دقائق.");
      return;
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    localStorage.setItem(resetCodeKey, JSON.stringify({ email, code, expiresAt: Date.now() + 10 * 60 * 1000 }));
    setResetStep("code");
    setResetCodeInput("");
    setMessage(`كود التحقق المحلي: ${code}`);
  }

  async function submitResetCode(event: React.FormEvent) {
    event.preventDefault();
    const email = resetEmail.trim().toLowerCase();
    const code = resetCodeInput.trim();
    if (!email || !code) return setMessage("اكتب كود التحقق.");
    if (useServerAuth || !isLocalHost) {
      try {
        setMessage("جار التحقق من الكود...");
        const response = await fetch("/api/auth/verify-reset-code", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: email, code }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(apiErrorMessage(payload, "كود التحقق غير صحيح أو انتهت صلاحيته."));
        setResetStep("newPassword");
        setMessage("");
        return;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "كود التحقق غير صحيح أو انتهت صلاحيته.");
        return;
      }
    }
    const stored = loadResetCode();
    if (!stored || stored.email !== email || stored.code !== code) return setMessage("كود التحقق غير صحيح.");
    if (Date.now() > stored.expiresAt) return setMessage("انتهت صلاحية الكود. اطلب كودا جديدا.");
    setResetStep("newPassword");
    setMessage("");
  }

  async function submitResetPassword(event: React.FormEvent) {
    event.preventDefault();
    const email = resetEmail.trim().toLowerCase();
    const code = resetCodeInput.trim();
    if (newPassword.length < 4) return setMessage("كلمة المرور الجديدة يجب ألا تقل عن 4 أحرف.");
    if (newPassword !== confirmPassword) return setMessage("تأكيد كلمة المرور غير مطابق.");
    if (useServerAuth || !isLocalHost) {
      try {
        setMessage("جار حفظ كلمة المرور الجديدة...");
        const response = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: email, code, newPassword }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(apiErrorMessage(payload, "تعذر تغيير كلمة المرور. حاول مرة أخرى"));
        finishReset("تم تغيير كلمة المرور بحمد الله. يمكنك تسجيل الدخول الآن.");
        return;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "تعذر الاتصال بالخادم. حاول مرة أخرى");
        return;
      }
    }
    const stored = loadResetCode();
    if (!stored || stored.email !== email || stored.code !== code || Date.now() > stored.expiresAt) return setMessage("كود التحقق غير صالح أو انتهت صلاحيته. أعد طلب الكود.");
    const localUsername = getLocalUser(email) ? email : localUsernameByEmail(email);
    if (!localUsername) return setMessage("اسم المستخدم غير مسجل في النظام.");
    saveLocalPassword(localUsername, newPassword);
    localStorage.removeItem(resetCodeKey);
    addAudit(null, "PASSWORD_RESET", "auth", undefined, undefined, { email });
    finishReset("تم تغيير كلمة المرور بحمد الله. يمكنك تسجيل الدخول الآن.");
  }

  function finishReset(successMessage: string) {
    setPassword(newPassword);
    setNewPassword("");
    setConfirmPassword("");
    setResetCodeInput("");
    setResetEmail("");
    setResetStep(null);
    setMessage(successMessage);
  }

  if (resetStep === "email") {
    return (
      <LoginShell compact onSubmit={forgotPassword}>
          <h1 className="zl-step-title">استعادة كلمة المرور</h1>
          <p className="zl-step-sub">اكتب اسم المستخدم فقط. سيتم إرسال كود تحقق مكوّن من 6 أرقام إلى بريد المسؤول (وليس إلى بريدك)، ثم تدخل الكود في الخطوة التالية. الكود صالح لمدة 10 دقائق.</p>
          <label className="zl-plain-label">اسم المستخدم</label>
          <input value={resetEmail} className="zl-plain-input" onChange={(event) => setResetEmail(event.target.value)} type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="اسم المستخدم" />
          {message && <div className={`zl-notice${/^(تم |إذا كان|كود التحقق|جار)/.test(message) ? " zl-notice-info" : ""}`} role="alert">{message}</div>}
          <button className="zl-btn" type="submit">إرسال كود التحقق</button>
          <button className="zl-btn-ghost" type="button" onClick={() => { setResetStep(null); setResetEmail(""); setMessage(""); }}>العودة لتسجيل الدخول</button>
      </LoginShell>
    );
  }

  if (resetStep === "code") {
    return (
      <LoginShell compact onSubmit={submitResetCode}>
          <h1 className="zl-step-title">كود التحقق</h1>
          <p className="zl-step-sub">تم بحمد الله إرسال كود التحقق إلى بريد المسؤول. اطلب الكود من المسؤول ثم أدخل الكود المكوّن من 6 أرقام هنا للمستخدم: <strong>{resetEmail}</strong></p>
          <label className="zl-plain-label">كود التحقق</label>
          <input value={resetCodeInput} className="zl-plain-input" onChange={(event) => setResetCodeInput(event.target.value)} inputMode="numeric" maxLength={6} autoComplete="one-time-code" />
          {message && <div className={`zl-notice${/^(تم |إذا كان|كود التحقق|جار)/.test(message) ? " zl-notice-info" : ""}`} role="alert">{message}</div>}
          <button className="zl-btn" type="submit">تحقق من الكود</button>
          <button className="zl-btn-ghost" type="button" onClick={forgotPassword}>إعادة إرسال الكود</button>
          <button className="zl-btn-ghost" type="button" onClick={() => { setResetStep(null); setResetEmail(""); setResetCodeInput(""); setMessage(""); }}>العودة لتسجيل الدخول</button>
      </LoginShell>
    );
  }

  if (resetStep === "newPassword") {
    return (
      <LoginShell compact onSubmit={submitResetPassword}>
          <h1 className="zl-step-title">كلمة مرور جديدة</h1>
          <p className="zl-step-sub">اختر كلمة مرور جديدة لا تقل عن 4 أحرف.</p>
          <label className="zl-plain-label">كلمة المرور الجديدة</label>
          <input value={newPassword} className="zl-plain-input" onChange={(event) => setNewPassword(event.target.value)} type="password" autoComplete="new-password" />
          <label className="zl-plain-label">تأكيد كلمة المرور الجديدة</label>
          <input value={confirmPassword} className="zl-plain-input" onChange={(event) => setConfirmPassword(event.target.value)} type="password" autoComplete="new-password" />
          {message && <div className={`zl-notice${/^(تم |إذا كان|كود التحقق|جار)/.test(message) ? " zl-notice-info" : ""}`} role="alert">{message}</div>}
          <button className="zl-btn" type="submit">حفظ كلمة المرور</button>
          <button className="zl-btn-ghost" type="button" onClick={() => { setResetStep("code"); setNewPassword(""); setConfirmPassword(""); setMessage(""); }}>رجوع</button>
      </LoginShell>
    );
  }

  return (
    <LoginShell onSubmit={submit}>
      <div className="zl-title" dir="rtl">
        <span className="zl-title-line" aria-hidden="true" />
        <h1>مرحباً بك في Zunion</h1>
        <span className="zl-title-line" aria-hidden="true" />
      </div>
      <p className="zl-sub">نظام إدارة المصنع والأوردرات</p>

      <div className="zl-field">
        <label className="zl-sr" htmlFor="zl-username">اسم المستخدم</label>
        <span className="zl-icon zl-icon-end" aria-hidden="true"><User size={22} /></span>
        <input id="zl-username" className="zl-input" value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" placeholder="اسم المستخدم" autoCapitalize="none" spellCheck={false} disabled={loggingIn} />
      </div>
      <div className="zl-field">
        <label className="zl-sr" htmlFor="zl-password">كلمة المرور</label>
        <span className="zl-icon zl-icon-end" aria-hidden="true"><Lock size={22} /></span>
        <input id="zl-password" className="zl-input zl-input-password" value={password} onChange={(event) => setPassword(event.target.value)} type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="كلمة المرور" disabled={loggingIn} />
        <button type="button" className="zl-eye" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"} aria-pressed={showPassword}>
          {showPassword ? <EyeOff size={22} /> : <Eye size={22} />}
        </button>
      </div>

      <div className="zl-row">
        <label className="zl-check">
          <input type="checkbox" checked={stayLoggedIn} onChange={(event) => setStayLoggedIn(event.target.checked)} disabled={loggingIn} />
          <span>تذكرني لمدة 14 يوم</span>
        </label>
        <button type="button" className="zl-link" onClick={() => { setResetStep("email"); setResetEmail(username.trim().toLowerCase()); setMessage(""); }}>نسيت كلمة المرور؟</button>
      </div>

      {message && <div className={`zl-notice${/^(تم |إذا كان|كود التحقق|جار)/.test(message) ? " zl-notice-info" : ""}`} role="alert">{message}</div>}
      <button className="zl-btn zl-btn-login" type="submit" disabled={loggingIn} aria-busy={loggingIn}>
        {loggingIn ? <Loader2 size={24} className="zl-spin-static" aria-hidden="true" /> : <LogIn size={24} aria-hidden="true" />}
        <span>{loggingIn ? "جار تسجيل الدخول..." : "تسجيل الدخول"}</span>
      </button>
    </LoginShell>
  );
}

function OptionalPasswordChangePanel({ session, onChanged }: { session: Session; onChanged?: (session: Session) => void }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const username = session.username || "";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (newPassword.trim() !== newPassword || newPassword.trim().length < 4) return setMessage("كلمة المرور الجديدة يجب أن تكون 4 أحرف على الأقل");
    if (newPassword !== confirmPassword) return setMessage("كلمتا المرور غير متطابقتين");

    if (useServerAuth || !isLocalHost) {
      try {
        const response = await fetch("/api/auth/mandatory-change-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(apiErrorMessage(payload, "تعذر تغيير كلمة المرور حالياً. حاول مرة أخرى"));
        const nextSession = { ...(payload.session as Session), mustChangePassword: false };
        localStorage.setItem(sessionKey, JSON.stringify(nextSession));
        onChanged?.(nextSession);
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setMessage("تم تغيير كلمة المرور بحمد الله");
        return;
      } catch (error) {
        return setMessage(error instanceof Error ? error.message : "تعذر الاتصال بالخادم. حاول مرة أخرى");
      }
    }

    const user = getLocalUser(username);
    if (!user || user.password !== currentPassword) return setMessage("كلمة المرور الحالية غير صحيحة");
    saveLocalPassword(username, newPassword);
    const nextSession = { ...session, mustChangePassword: false };
    localStorage.setItem(sessionKey, JSON.stringify(nextSession));
    addAudit(nextSession, "PASSWORD_CHANGED", "auth", username, undefined, { username });
    onChanged?.(nextSession);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setMessage("تم تغيير كلمة المرور بحمد الله");
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>تغيير كلمة المرور</h2>
        <span className="badge badge-gray">اختياري</span>
      </div>
      <form className="settings-form" onSubmit={submit}>
        <label>كلمة المرور الحالية</label>
        <input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" />
        <label className="zl-plain-label">كلمة المرور الجديدة</label>
        <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" />
        <label className="zl-plain-label">تأكيد كلمة المرور الجديدة</label>
        <input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" />
        {message && <div className={`zl-notice${/^(تم |إذا كان|كود التحقق|جار)/.test(message) ? " zl-notice-info" : ""}`} role="alert">{message}</div>}
        <button className="primary-btn">تغيير كلمة المرور</button>
      </form>
    </section>
  );
}

function cardIconFor(title: string): LucideIcon {
  if (title.includes("إيراد") || title.includes("الإيرادات")) return Banknote;
  if (title.includes("مصروف")) return Receipt;
  if (title.includes("الصافي")) return CircleDollarSign;
  if (title.includes("أوردر") || title.includes("اوردر")) return ClipboardList;
  if (title.includes("تشغيل")) return Cog;
  if (title.includes("تشطيب")) return Paintbrush;
  if (title.includes("جاهز") || title.includes("إرسال")) return Send;
  if (title.includes("تسليم")) return Truck;
  if (title.includes("مستخدم")) return Users;
  if (title.includes("مرور")) return KeyRound;
  if (title.includes("حساب")) return WalletCards;
  if (title.includes("شعار")) return Image;
  if (title.includes("عميل")) return UserPlus;
  if (title.includes("بحث")) return Search;
  if (title.includes("منتج")) return PackagePlus;
  return Wallet;
}

function StatCard({ title, value, tone = "", icon: Icon }: { title: string; value: ReactNode; tone?: string; icon?: LucideIcon }) {
  const CardIcon = Icon || cardIconFor(title);
  const valueText = typeof value === "string" || typeof value === "number" ? String(value) : "";
  const isLong = valueText.length > 14;
  return (
    <div className={`stat-card ${tone} ${isLong ? "long-value" : ""}`}>
      <div className="stat-text">
        <span>{title}</span>
        <strong>{value}</strong>
      </div>
      <div className="stat-icon" aria-hidden="true">
        <CardIcon size={24} strokeWidth={2.4} />
      </div>
    </div>
  );
}

function ActionCard({ title, onClick, icon: Icon }: { title: string; onClick: () => void; icon?: LucideIcon }) {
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
function SectionMenu({ section, onSelect, canAccess }: { section: SidebarItemConfig; onSelect: (view: View) => void; canAccess: (view: View) => boolean }) {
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

function LoadingPanel() {
  return <section className="panel"><p className="muted">جار تحميل البيانات...</p></section>;
}

function ErrorPanel({ message }: { message: string }) {
  return <section className="panel"><p className="notice">{message}</p></section>;
}

function EmptyRow({ colSpan }: { colSpan: number }) {
  return <tr><td colSpan={colSpan} className="empty-cell">لا توجد بيانات</td></tr>;
}

function orderClientName(order: DbOrder) {
  return order.customer_name || order.client_name || order.customer_name_snapshot || "-";
}

function orderParty(order: DbOrder) {
  return order.party || order.source_party || order.source_person || "-";
}

function orderPieces(order: DbOrder) {
  return order.pieces_count ?? order.quantity ?? 0;
}

type OrdersListRecord = Partial<Record<keyof Order | keyof DbOrder | "added_by" | "creator_name_snapshot" | "creator_name" | "username" | "user_email" | "product_name_snapshot" | "message_text", unknown>>;

const ordersListHeaders = [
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
  "رسالة العميل",
] as const;

const finishListHeaders = [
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
const trackingListHeaders = ordersListHeaders;

/**
 * Fixed column widths (px) per header set, so the one table that renders both the
 * header and the body sizes every column identically and each heading sits exactly
 * above its values. Index order matches the matching *Headers array.
 */
const ordersListColWidths = [220, 120, 140, 150, 110, 90, 90, 90, 80, 130, 130, 110, 170];
const finishListColWidths = [240, 150, 130, 150, 90, 90, 80, 140, 130, 110];
function colWidthsFor(headers: readonly string[]): number[] {
  if (headers === finishListHeaders) return finishListColWidths;
  return ordersListColWidths;
}

/** An open worker/supervisor assignment window for one order (تشغيل تطريز). */
type StaffWindowState = { workers: string[]; supervisors: string[]; saving: boolean; error: string };

/** Same set of names regardless of order (used to detect unsaved assignment edits). */
function sameNames(a: string[], b: string[]) {
  return a.length === b.length && [...a].sort().join("\u0000") === [...b].sort().join("\u0000");
}

/** Calendar day (YYYY-MM-DD) of a timestamp in the business time zone. */
function cairoDateKey(value: unknown): string {
  const parsed = new Date(String(value ?? ""));
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).format(parsed);
}

type OrderHistory = {
  created_at: string;
  creator_name: string;
  edits: { id: string; editor_name: string; created_at: string; changes: { field: string; label: string; from: unknown; to: unknown }[] }[];
};

function historyValueText(field: string, value: unknown): string {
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

/**
 * Redesigned read-only order-details view: header + prominent order number, a
 * compact info grid with the QR code beside it, then التفاصيل, طريقة التشغيل, and
 * the أمر الشغل / شكل توضيحي attachment panels, with سجل التعديلات in a collapsible
 * section. Shown in place of the form while viewing a saved order; editing still
 * uses the form via the تعديل button.
 */
function OrderDetailsReadView({ order, canEdit, onEdit, onPrint, onViewImage }: {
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

function valueText(value: unknown, fallback = "—") {
  const text = normalizeDigitsToEnglish(value).trim();
  return text || fallback;
}


function orderDisplayNumber(order: OrdersListRecord) {
  return valueText(order.order_number);
}

function orderDisplayClient(order: OrdersListRecord) {
  return valueText(order.client_name || order.customer_name || order.customer_name_snapshot);
}

function orderDisplayType(order: OrdersListRecord) {
  return valueText(order.productName || order.product_name_snapshot || order.order_type || order.service_type);
}

function orderDisplayLogo(order: OrdersListRecord) {
  return valueText(order.logoName || order.logo_place || order.logo_status);
}

function orderDisplayParty(order: OrdersListRecord) {
  return valueText(order.source_person || order.source_party || order.party);
}

function orderDisplayColor(order: OrdersListRecord) {
  return valueText(order.color);
}

function orderDisplayQuantity(order: OrdersListRecord) {
  return formatNumber(Number(order.quantity ?? order.pieces_count ?? 0));
}

function normalizedOperationStatus(value: unknown) {
  const text = String(value ?? "").trim();
  if (["تم", "تم التشغيل", "مكتمل", "completed", "done", "WORKER_DONE"].includes(text)) return "تم";
  if (["جاري التشغيل", "قيد التشغيل", "بدأ التشغيل", "في التشغيل", "operation", "WORKER_STARTED", "SENT_TO_WORKER"].includes(text)) return "جاري التشغيل";
  return "لم يبدأ";
}

function normalizedFinishingStatus(value: unknown) {
  const text = String(value ?? "").trim();
  if (["تم", "تم التشطيب", "مكتمل", "completed", "done", "FINISH_DONE"].includes(text)) return "تم";
  if (["جاري التشطيب", "قيد التشطيب", "بدأ التشطيب", "في التشطيب", "finishing", "FINISH_STARTED", "SENT_TO_FINISH"].includes(text)) return "جاري التشطيب";
  return "لم يبدأ";
}

// Derive the work-flow status from the modern orders columns (status enum +
// work_stage) when the legacy per-stage columns are absent.
function isSewingOrder(order: OrdersListRecord) {
  return isSewingType(order.order_type || order.service_type || order.productName || order.product_name_snapshot);
}

function isPrintingOrder(order: OrdersListRecord) {
  return isPrintingType(order.order_type || order.service_type || order.productName || order.product_name_snapshot);
}

function orderOperationStatusText(order: OrdersListRecord) {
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

function orderFinishingStatusText(order: OrdersListRecord) {
  if (order.finishing_status) return normalizedFinishingStatus(order.finishing_status);
  const status = String(order.status || "").trim();
  if (status === "FINISH_DONE") return "تم";
  if (["SENT_TO_FINISH", "FINISH_STARTED"].includes(status)) return "جاري التشطيب";
  return "لم يبدأ";
}

// Arabic label for the dashboard "آخر الأوردرات" status column.
function orderDashboardStatus(order: DbOrder) {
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

function orderReadyStatus(order: OrdersListRecord) {
  const text = String(order.delivery_status || order.order_status || order.workStage || order.work_stage || order.status || "").trim();
  // A finished/completed order reads as "تم الانتهاء" in متابعة أوردرات.
  return ["جاهز", "جاهز للإرسال", "تم التسليم", "completed", "READY", "DELIVERED", "CUSTOMER_MESSAGED"].includes(text) ? "تم الانتهاء" : "غير جاهز";
}

function listBadgeClass(value: string) {
  if (value === "تم" || value === "جاهز") return "badge badge-green";
  if (value === "جاري التشغيل" || value === "جاري التشطيب") return "badge badge-amber";
  if (value === "غير جاهز") return "badge badge-red";
  return "badge badge-gray";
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
    valueText(order.client_message || order.message_text),
  ];
}

function CustomerDrawer({ open, onClose, customerCode, customerName, customers, orders, session, setView, onOrderClick, onOpenAccount }: {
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
        <button className="cd-close" onClick={onClose} aria-label="إغلاق"><X size={20} /></button>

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

function OrderDetailsDrawer({ open, onClose, order, customers, setOrders, session, setView, onCustomerClick }: {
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
        <button className="cd-close" onClick={onClose} aria-label="إغلاق"><X size={20} /></button>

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
              {order.client_message && <div className="od-note"><span className="od-note-label">رسالة العميل</span><p>{order.client_message}</p></div>}
              {order.notes && <div className="od-note"><span className="od-note-label">ملاحظات</span><p>{order.notes}</p></div>}
              {order.internal_notes && <div className="od-note"><span className="od-note-label">ملاحظات داخلية</span><p>{order.internal_notes}</p></div>}
              {!order.quality_notes && !order.production_notes && !order.finishing_notes && !order.client_message && !order.notes && !order.internal_notes && <p className="cd-empty">لا توجد ملاحظات</p>}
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

type SearchKind = "order" | "customer" | "product" | "user";
type SearchableUser = { id: string; username: string; fullName: string; email: string; role: string; status: "active" | "inactive"; lastLoginAt?: string };
type SearchResultItem = {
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
type SearchGroups = { orders: SearchResultItem[]; customers: SearchResultItem[]; products: SearchResultItem[]; users: SearchResultItem[] };
type SearchTotals = Record<SearchKind, number>;
type SearchApiResponse = {
  orders: Record<string, unknown>[];
  ordersTotal: number;
  customers: Record<string, unknown>[];
  customersTotal: number;
  products: Record<string, unknown>[];
  productsTotal: number;
  users: Record<string, unknown>[];
  usersTotal: number;
};
const EMPTY_SEARCH_GROUPS: SearchGroups = { orders: [], customers: [], products: [], users: [] };
const searchSections: Array<{ kind: SearchKind; label: string; icon: LucideIcon }> = [
  { kind: "order", label: "الأوردرات", icon: ClipboardList },
  { kind: "customer", label: "العملاء", icon: Users },
  { kind: "product", label: "المنتجات", icon: PackagePlus },
  { kind: "user", label: "المستخدمون", icon: User },
];
const groupKeyOf = (kind: SearchKind): keyof SearchGroups => ({ order: "orders", customer: "customers", product: "products", user: "users" }[kind] as keyof SearchGroups);
const gsKeyOf = (item: { kind: SearchKind; id: string }) => `${item.kind}:${item.id}`;

function searchText(...values: unknown[]): string[] {
  return values.map((value) => String(value ?? "").toLowerCase().trim()).filter(Boolean);
}
function scoreMatch(fields: string[], q: string): number {
  let best = 0;
  for (const field of fields) {
    if (!field) continue;
    if (field === q) best = Math.max(best, 100);
    else if (field.startsWith(q)) best = Math.max(best, 60);
    else if (field.includes(q)) best = Math.max(best, 30);
  }
  return best;
}
function orderStatusTone(status: string): string {
  if (status === "تم التسليم" || status === "جاهز") return "gs-badge-green";
  if (status === "في التشغيل" || status === "في التشطيب" || status === "متأخر") return "gs-badge-amber";
  if (status === "مشكلة جودة") return "gs-badge-red";
  return "gs-badge-gray";
}
function orderSearchFields(order: Order, customer?: Customer): string[] {
  return searchText(
    order.order_number, order.client_name, order.client_code, order.phone,
    order.source_person, order.created_by, order.order_type, order.productName,
    order.customParty, order.paymentMethod, order.materialsStatus,
    order.delivery_date, order.order_status, order.operation_status, order.finishing_status,
    order.workStage, order.workflow_stage, order.notes, order.internal_notes,
    order.production_notes, order.finishing_notes, order.quality_notes, order.client_message, order.details,
    order.logo_place,
    order.logoName,
    customer?.email, customer?.address,
    ...(order.items || []).map((item) => [item.product_name, item.details, item.quality, item.logo_place]).flat(),
  );
}
function orderSearchItem(order: Order, customer?: Customer): SearchResultItem {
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
function customerSearchItem(customer: Customer): SearchResultItem {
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
function productSearchItem(product: Product): SearchResultItem {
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
function userSearchItem(user: SearchableUser): SearchResultItem {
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
function managedToSearchable(managed: ManagedUser): SearchableUser {
  return { id: managed.id, username: managed.username, fullName: managed.fullName, email: managed.email, role: managed.role, status: managed.status, lastLoginAt: managed.lastLoginAt };
}
function serverUserToSearchable(row: Record<string, unknown>): SearchableUser {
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
function localSearchAll(q: string, orders: Order[], customers: Customer[], products: Product[], users: SearchableUser[]) {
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
function mapServerResults(result: SearchApiResponse, customers: Customer[]) {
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

function highlightText(text: string, q: string): React.ReactNode {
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

function GlobalSearchBar({ orders, customers, products, onOrderClick, onCustomerClick, onProductClick, onUserClick }: {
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

function ProductDrawer({ open, onClose, product, orders, setView }: {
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
        <button className="cd-close" onClick={onClose} aria-label="إغلاق"><X size={20} /></button>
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

function UserDrawer({ open, onClose, user, orders }: {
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
        <button className="cd-close" onClick={onClose} aria-label="إغلاق"><X size={20} /></button>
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

function OrdersListRow({ order, onCustomerClick, onOrderClick, highlight }: { order: OrdersListRecord; onCustomerClick?: (code: string, name: string) => void; onOrderClick?: (orderId: string) => void; highlight?: boolean }) {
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
      <td>{valueText(order.client_message || order.message_text)}</td>
    </tr>
  );
}

function FinishOrdersListRow({ order, onCustomerClick, onOrderClick, highlight }: { order: OrdersListRecord; onCustomerClick?: (code: string, name: string) => void; onOrderClick?: (orderId: string) => void; highlight?: boolean }) {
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

const dashboardStatusTone: Record<string, string> = { "جديد": "blue", "في التشغيل": "amber", "في التشطيب": "violet", "جاهز": "green", "تم التسليم": "green", "ملغي": "red" };

/** Unfinished orders due within a week, most urgent first. */
function dashboardDueOrders(orders: DbOrder[]) {
  return orders
    .filter((order) => order.delivery_date && !["جاهز", "تم التسليم", "ملغي"].includes(orderDashboardStatus(order)))
    .map((order) => ({ order, days: daysUntil(String(order.delivery_date).slice(0, 10)) }))
    .filter((item) => item.days <= 7)
    .sort((a, b) => a.days - b.days);
}

function Dashboard({ setView, canOpen, canSeeFinancials }: { setView: (view: View) => void; canOpen: (view: View) => boolean; canSeeFinancials: boolean }) {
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

function FinanceMiniTable({ title, rows }: { title: string; rows: DbTransaction[] }) {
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

function OrderSearchModal({ open, onClose, onSelectOrder }: { open: boolean; onClose: () => void; onSelectOrder: (order: Order) => void }) {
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

function OrderForm({ initial, startAsDraft = false, customers = [], products = [], parties = [], canAddProduct = false, canManageParties = false, onAddProduct, onCreateParty, onUpdateParty, onCancel, onOpenOrder, onSave, onSaveDraft, onSendToProduction, readOnly: readOnlyProp = false, canEdit = false, onViewImage, onPrint, closeSaveMode = "save", onDirtyChange, registerActions, onRetryDraftNavigation, onDraftCompleted }: { initial?: Order; startAsDraft?: boolean; customers?: Customer[]; products?: Product[]; parties?: Party[]; canAddProduct?: boolean; canManageParties?: boolean; onAddProduct?: () => void; onCreateParty?: (name: string) => Promise<void> | void; onUpdateParty?: (id: string, changes: { name?: string; active?: boolean }) => Promise<void> | void; onCancel?: () => void; onOpenOrder?: (order: Order) => void; onSave: (order: Order) => void | Promise<Order | void>; onSaveDraft?: (order: Order) => void | Promise<Order | void>; onSendToProduction?: (order: Order) => void | Promise<Order | void>; readOnly?: boolean; canEdit?: boolean; onViewImage?: (src: string, title: string) => void; onPrint?: (order: Order) => void; tabId?: string; closeSaveMode?: "draft" | "save"; onDirtyChange?: (dirty: boolean) => void; registerActions?: (actions: { saveForClose: () => Promise<boolean> } | null) => void; onRetryDraftNavigation?: () => void; onDraftCompleted?: () => void }) {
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

function DraftsPage({ orders, onResume, onDelete }: { orders: Order[]; onResume: (order: Order) => void; onDelete?: (order: Order) => Promise<void> }) {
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

function Field({ label, value, onChange, type = "text", className, disabled }: { label: string; value: string | number; onChange: (value: string) => void; type?: string; className?: string; disabled?: boolean }) {
  const normalizedValue = normalizeDigitsToEnglish(value);
  const inputClassName = type === "date" ? `date-input ${normalizedValue ? "has-value" : "empty"}` : undefined;
  return <label className={className}>{label}<input className={inputClassName} type={type} value={normalizedValue} onChange={(event) => onChange(normalizeDigitsToEnglish(event.target.value))} disabled={disabled} /></label>;
}

function ErrorText({ message }: { message?: string }) {
  return message ? <small className="field-error">{message}</small> : null;
}

function PartyField({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled?: boolean }) {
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

function Readonly({ label, value, className }: { label: string; value: number; className?: string }) {
  return <label className={className}>{label}<input value={formatNumber(value)} readOnly /></label>;
}

function ReadonlyText({ label, value, className }: { label: string; value: string; className?: string }) {
  return <label className={className}>{label}<input value={normalizeDigitsToEnglish(value)} readOnly /></label>;
}

function Select({ label, value, options, onChange, className, disabled }: { label: string; value: string; options: string[]; onChange: (value: string) => void; className?: string; disabled?: boolean }) {
  return <label className={className}>{label}<select value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled}>{options.map((option) => <option key={option}>{option}</option>)}</select></label>;
}

function compactDateValue(value: string) {
  if (!value) return "";
  const parts = normalizeDigitsToEnglish(value).split("-");
  const [year, month, day] = parts;
  const monthNum = Number(month);
  const dayNum = Number(day);
  if (!year || !month || !day || Number.isNaN(monthNum) || Number.isNaN(dayNum)) return normalizeDigitsToEnglish(value).replace(/NaN/g, "");
  return `${year}-${monthNum}-${dayNum}`;
}

function StageSelect({ label, value, onChange, disabled }: { label: string; value: WorkStage; onChange: (value: WorkStage) => void; disabled?: boolean }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value as WorkStage)} disabled={disabled}>
        {workStageOptions.map((stage) => <option key={stage} value={stage}>{stageLabel(stage)}</option>)}
      </select>
    </label>
  );
}

function RedDatePicker({ label, value, onChange, error, className, required, disabled }: { label: string; value: string; onChange: (value: string) => void; error?: string; className?: string; required?: boolean; disabled?: boolean }) {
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

type ImageInputWithClipboardProps = {
  label: string;
  value: string;
  fileName?: string;
  fileSize?: number;
  source?: "upload" | "clipboard";
  active?: boolean;
  status?: string;
  large?: boolean;
  required?: boolean;
  pasteOnly?: boolean;
  pasteLabel?: string;
  error?: string;
  disabled?: boolean;
  onActivate: () => void;
  onPaste: () => void;
  onRemove: () => void;
  onDropFile?: (file: File) => void;
  /** Opens the image in a preview window without leaving the form. */
  onView?: () => void;
};

function formatFileSize(size?: number) {
  if (!size) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function AttachmentImage({ src, alt, className, onOpen }: { src: string; alt: string; className?: string; onOpen?: () => void }) {
  const [status, setStatus] = useState<"loading" | "loaded" | "error">("loading");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!src) {
      setStatus("error");
      return;
    }
    let cancelled = false;
    setStatus("loading");
    // Probe with a detached Image so the result never depends on layout/lazy-loading,
    // and always resolve within a bounded time so "جارٍ التحميل" can never hang forever.
    const probe = new window.Image();
    probe.onload = () => { if (!cancelled) setStatus("loaded"); };
    probe.onerror = () => { if (!cancelled) setStatus("error"); };
    probe.src = src;
    const timer = window.setTimeout(() => {
      if (!cancelled) setStatus((current) => (current === "loading" ? "error" : current));
    }, 12000);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [src, attempt]);
  const retry = (event: React.MouseEvent) => {
    event.stopPropagation();
    setAttempt((current) => current + 1);
  };
  return (
    <>
      <div className={`attachment-thumb${className ? ` ${className}` : ""}${status === "loaded" ? " has-image" : ""}`}>
        {status === "loading" && <div className="attachment-loading"><Loader2 size={16} className="spin" /><span>جارٍ التحميل…</span></div>}
        {status === "error" && (
          <div className="attachment-retry">
            <ImageOff size={16} />
            <span>تعذر تحميل الصورة</span>
            <button type="button" className="ghost-btn compact" onClick={retry}><RefreshCw size={12} /> إعادة المحاولة</button>
          </div>
        )}
        {status === "loaded" && (
          <img
            src={src}
            alt={alt}
            className="upload-preview"
            onClick={(event) => {
              if (!onOpen) return setPreviewOpen(true);
              event.stopPropagation();
              onOpen();
            }}
            onError={() => setStatus("error")}
          />
        )}
      </div>
      {previewOpen && status === "loaded" && (
        <div className="attachment-lightbox" onClick={() => setPreviewOpen(false)} role="dialog" aria-label={`معاينة ${alt}`}><PopupWindowControls onClose={() => setPreviewOpen(false)} />
          <button className="attachment-lightbox-close" onClick={() => setPreviewOpen(false)} aria-label="إغلاق المعاينة"><X size={20} /></button>
          <img src={src} alt={alt} onClick={(event) => event.stopPropagation()} />
        </div>
      )}
    </>
  );
}

const VIEWER_MIN_SCALE = 0.05;
const VIEWER_MAX_SCALE = 8;
const VIEWER_STEP = 1.25;

/** Internal image tab: zoom in/out, fit to the available area, or show at original size. */
function ImageViewer({ src, title }: { src: string; title: string }) {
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

function ImageInputWithClipboard({ label, value, fileName, fileSize, source, active, status, large, required, pasteOnly, pasteLabel, error, disabled, onActivate, onPaste, onRemove, onDropFile, onView }: ImageInputWithClipboardProps) {
  const [dragOver, setDragOver] = useState(false);
  const classNames = `image-clipboard-field${active ? " active" : ""}${large ? " large" : ""}${dragOver ? " drag-over" : ""}${error ? " has-error" : ""}${disabled ? " nf-readonly-control" : ""}`;
  return (
    <div
      className={classNames}
      tabIndex={disabled ? -1 : 0}
      onFocus={disabled ? undefined : onActivate}
      onClick={disabled ? undefined : onActivate}
      onDragOver={disabled ? undefined : (event) => { event.preventDefault(); setDragOver(true); }}
      onDragEnter={disabled ? undefined : (event) => { event.preventDefault(); setDragOver(true); }}
      onDragLeave={disabled ? undefined : () => setDragOver(false)}
      onDrop={disabled ? undefined : (event) => { event.preventDefault(); setDragOver(false); const file = event.dataTransfer.files?.[0]; if (file) onDropFile?.(file); }}
    >
      <span className="image-field-label">{label}{required && <em className="nf-required">*</em>}</span>
      <div className="image-field-actions">
        {!disabled && <button type="button" className="ghost-btn compact image-paste-btn" aria-label={`لصق ${label} من الحافظة`} onClick={onPaste}>{pasteOnly ? "لصق" : (pasteLabel || "لصق الصورة من الحافظة")}</button>}
        {value && onView && <button type="button" className="ghost-btn compact image-view-btn" aria-label={`عرض ${label}`} onClick={(event) => { event.stopPropagation(); onView(); }}><Eye size={13} /> عرض الصورة</button>}
        {value && !disabled && <button type="button" className="ghost-btn compact" aria-label={`حذف ${label}`} onClick={onRemove}>حذف الصورة</button>}
      </div>
      {value && (
        <div className="image-preview-box">
          <AttachmentImage src={value} alt={`معاينة ${label}`} onOpen={onView} />
        </div>
      )}
      <div className="image-file-meta">
        {fileName && <span>{source === "clipboard" ? `تم لصق الصورة بحمد الله - ${fileName}` : fileName}</span>}
        {fileSize ? <small>{formatFileSize(fileSize)}</small> : null}
        {status && <small>{status}</small>}
      </div>
      <ErrorText message={error} />
    </div>
  );
}

type WorkerSpreadRow = {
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

function workerRowFromOrder(order: Order): WorkerSpreadRow {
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

type SewingRow = {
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

function sewingRowFromRaw(row: Record<string, unknown>): SewingRow {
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

type PrintingRow = {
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

function printingRowFromRaw(row: Record<string, unknown>): PrintingRow {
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

type FinishingRow = {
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

function finishingRowFromRaw(row: Record<string, unknown>): FinishingRow {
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

function formatDisplayDate(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return raw;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function workerNameOptions(): string[] {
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

function supervisorNameOptions(): string[] {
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

function applyBackendStatus(order: Order, status: string): Order {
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

function measureTextWidth(text: string, fontValue: string) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return text.length * 7;
  ctx.font = fontValue;
  return ctx.measureText(text).width;
}

function fitSelectFont(select: HTMLSelectElement) {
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

function fitTextElement(el: HTMLElement, baseSize: number) {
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

function applyWsTextFit(container: HTMLElement) {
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

type MachineAssignment = {
  id: string;
  order_id: string;
  machine_name: string;
  position: number;
};

type MachineDistModal =
  | { kind: "add"; machine: string; position: number }
  | { kind: "edit"; assignmentId: string; machine: string };


function MachineDistributionPage({ orders, session, machines, onMachinesChanged, onOrderClick, onDirtyChange }: { orders: Order[]; session: Session; machines: MachineRecord[]; onMachinesChanged?: () => void; onOrderClick?: (orderId: string) => void; onDirtyChange?: (dirty: boolean) => void }) {
  const [assignments, setAssignments] = useState<MachineAssignment[]>([]);
  const [savedMachines, setSavedMachines] = useState<MachineRecord[] | null>(null);
  const knownMachines = savedMachines ?? machines;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [addModal, setAddModal] = useState<Extract<MachineDistModal, { kind: "add" }> | null>(null);
  const [editModal, setEditModal] = useState<Extract<MachineDistModal, { kind: "edit" }> | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmRemoveMode, setConfirmRemoveMode] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [distributionOrders, setDistributionOrders] = useState<Order[]>([]);
  useEffect(() => {
    let active = true;
    let generation = 0;
    const refresh = async () => {
      const request = ++generation;
      try {
        const data = await backendJson<{assignments:MachineAssignment[];orders:Record<string,unknown>[];machines?:MachineRecord[]}> ("/api/machine-assignments");
        if (!active || request !== generation) return;
        setAssignments(data.assignments);
        if(data.machines) setSavedMachines(data.machines);
        setDistributionOrders(data.orders.map(orderFromApi));
        setLoadError("");
      } catch(error) { if(active && request===generation) setLoadError(error instanceof Error ? error.message : "تعذر تحميل توزيع المكن"); }
      finally {if(active) setLoading(false);}
    };
    void refresh();
    const unsubscribe = subscribeProductionChanges(({completedOrderId}) => {
      if(completedOrderId) {
        setAssignments(current=>{
          const machine=current.find(a=>a.order_id===completedOrderId)?.machine_name;
          let position=0;
          return current.filter(a=>a.order_id!==completedOrderId).sort((a,b)=>a.position-b.position).map(a=>a.machine_name===machine?{...a,position:++position}:a);
        });
        setDistributionOrders(current=>current.filter(o=>o.id!==completedOrderId));
        setSelectedOrderId(current=>current===completedOrderId?null:current);
      }
      void refresh();
    });
    const stopPolling = pollWhileVisible(refresh,30_000);
    return () => {active=false;generation++;unsubscribe();stopPolling();};
  }, []);

  const boardMachines = useMemo(() => {
    const displayed = knownMachines.filter(m=>m.active || assignments.some(a=>a.machine_name.trim().toLowerCase()===m.name.trim().toLowerCase()));
    return [...displayed].sort((a,b)=>a.position-b.position).map(m=>m.name).reverse();
  }, [knownMachines,assignments]);
  const byMachine: Partial<Record<string, Map<number, MachineAssignment>>> = {};
  for (const machine of boardMachines) byMachine[machine] = new Map();
  for (const assignment of assignments) {
    const bucket = byMachine[assignment.machine_name];
    if (bucket) bucket.set(Number(assignment.position || 0), assignment);
  }
  const rowCount = Math.max(3, ...assignments.map(assignment => Number(assignment.position) + 1));
  const assignedOrderIds = useMemo(() => new Set(assignments.map((a) => a.order_id)), [assignments]);
  const orderById = useMemo(() => new Map(distributionOrders.map((o) => [o.id, o])), [distributionOrders]);
  useEffect(()=>{
    if(selectedOrderId && (!distributionOrders.some(o=>o.id===selectedOrderId) || assignments.some(a=>a.order_id===selectedOrderId))) setSelectedOrderId(null);
    if(editModal && !assignments.some(a=>a.id===editModal.assignmentId)){setEditModal(null);setMoveTarget("");setConfirmRemoveMode(false);}
  },[distributionOrders,assignments,selectedOrderId,editModal]);

  function machineQueue(machine: string): MachineAssignment[] {
    return assignments
      .filter((a) => a.machine_name === machine)
      .sort((a, b) => (Number(a.position || 0)) - (Number(b.position || 0)));
  }

  // The "add" and "edit" windows are independent floating windows; either can
  // stay open while the other is used.
  function openAdd(machine: string, position: number) {
    // Re-targeting an open add window keeps the order already picked in it.
    if (!addModal) {
      setSearchQuery("");
      setSelectedOrderId(null);
    }
    setErr("");
    setMsg("");
    setAddModal({ kind: "add", machine, position });
  }

  function openEdit(assignmentId: string, machine: string) {
    if (editModal && editModal.assignmentId !== assignmentId && moveTarget && moveTarget !== editModal.machine) {
      setErr("احفظ أو أغلق نافذة تعديل التوزيع المفتوحة أولاً");
      return;
    }
    if (editModal?.assignmentId === assignmentId) return;
    setMoveTarget(machine);
    setConfirmRemoveMode(false);
    setErr("");
    setMsg("");
    setEditModal({ kind: "edit", assignmentId, machine });
  }

  function closeAddModal() {
    setAddModal(null);
  }

  function closeEditModal() {
    setEditModal(null);
    setConfirmRemoveMode(false);
  }

  async function confirmAdd(): Promise<boolean> {
    const modal = addModal;
    if (!modal || modal.kind !== "add" || !selectedOrderId || !modal.machine || busy || !distributionOrders.some(o=>o.id===selectedOrderId) || assignedOrderIds.has(selectedOrderId)) return false;
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const {assignment} = await backendJson<{ assignment: MachineAssignment }>("/api/machine-assignments", {
        method: "POST",
        body: JSON.stringify({ order_id: selectedOrderId, machine_name: modal.machine, position: modal.position }),
      });
      setAssignments(current => [...current.filter(a=>a.id!==assignment.id),assignment]);
      publishProductionChange();
      setMsg(`تم بحمد الله توزيع الأوردر على ${modal.machine}`);
      setAddModal(null);
      return true;
    } catch (error) {
      setErr(error instanceof Error ? error.message : "تعذر حفظ التوزيع");
      publishProductionChange();
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function confirmMove(): Promise<boolean> {
    const modal = editModal;
    if (!modal || modal.kind !== "edit") return false;
    if (!moveTarget || moveTarget === modal.machine || busy) return false;
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const data = await backendJson<{ assignment: MachineAssignment }>(`/api/machine-assignments/${encodeURIComponent(modal.assignmentId)}`, {
        method: "PATCH",
        body: JSON.stringify({ machine_name: moveTarget }),
      });
      setAssignments((current) => current.map((a) => (a.id === data.assignment.id ? data.assignment : a)));
      publishProductionChange();
      setEditModal({ kind: "edit", assignmentId: data.assignment.id, machine: data.assignment.machine_name });
      setMoveTarget(data.assignment.machine_name);
      setMsg(`تم بحمد الله نقل الأوردر إلى ${data.assignment.machine_name}`);
      return true;
    } catch (error) {
      setErr(error instanceof Error ? error.message : "تعذر نقل الأوردر");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function reorderStep(assignmentId: string, direction: -1 | 1) {
    if (busy) return;
    const assignment = assignments.find((a) => a.id === assignmentId);
    if (!assignment) return;
    const queue = machineQueue(assignment.machine_name);
    const index = queue.findIndex((item) => item.id === assignmentId);
    if (index < 0) return;
    const target = index + direction;
    if (target < 0 || target >= queue.length) return;
    const ids = queue.map((item) => item.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      await backendJson("/api/machine-assignments/reorder", {
        method: "PATCH",
        body: JSON.stringify({ machine_name: assignment.machine_name, ids }),
      });
      setAssignments((current) => current.map((a) => {
        if (a.machine_name !== assignment.machine_name) return a;
        const idx = ids.indexOf(a.id);
        return idx >= 0 ? { ...a, position: idx + 1 } : a;
      }));
      setMsg("تم بحمد الله ترتيب الطابور");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "تعذر ترتيب الطابور");
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemove() {
    const modal = editModal;
    if (!modal || modal.kind !== "edit" || busy) return;
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      await backendJson(`/api/machine-assignments/${encodeURIComponent(modal.assignmentId)}`, { method: "DELETE" });
      setAssignments((current) => current.filter((a) => a.id !== modal.assignmentId));
      publishProductionChange();
      setMsg("تمت بحمد الله إزالة الأوردر من الجدول (الأوردر نفسه لم يُحذف)");
      setEditModal(null);
    } catch (error) {
      setErr(error instanceof Error ? error.message : "تعذر إزالة الأوردر");
    } finally {
      setBusy(false);
    }
  }

  const boardDirty = Boolean(addModal && selectedOrderId) || Boolean(editModal && moveTarget && moveTarget !== editModal.machine);
  useEffect(() => { onDirtyChange?.(boardDirty); }, [boardDirty, onDirtyChange]);

  function renderAddModal() {
    const modal = addModal;
    if (!modal) return null;
    const query = searchQuery.trim();
    const eligible = distributionOrders.filter(order => !assignedOrderIds.has(order.id));
    const matches = eligible.filter((order) => !query || order.order_number.includes(query)).slice(0, 20);
    const selectedOrder = eligible.find(order => order.id === selectedOrderId);
    return (
      <DraggableDialog
        dialogClassName="md-modal md-add-modal"
        headClassName="md-modal-head"
        closeClassName="ws-modal-close md-modal-close"
        ariaLabel="إضافة أوردر"
        onClose={closeAddModal}
        dirty={Boolean(selectedOrderId)}
        onSave={confirmAdd}
        title={<h3 className="md-modal-title">إضافة أوردر</h3>}
      >
          <input className="md-search-input" autoFocus aria-label="ابحث برقم الأوردر" placeholder="ابحث برقم الأوردر" value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setSelectedOrderId(null); }} />
          <div className="md-search-list">
            {matches.length === 0 ? (
              <div className="md-search-empty">{query ? "لا توجد نتائج" : "أرقام الأوردرات المتاحة (من غير المُوزّعة)"}</div>
            ) : matches.map((order) => (
              <button key={order.id} type="button" className={`md-search-hit${selectedOrderId === order.id ? " md-search-hit-selected" : ""}`} onClick={() => setSelectedOrderId(order.id)}>
                <span className="md-hit-num">{order.order_number}</span>
                <span className="md-hit-type">{order.order_type || order.productName || ""}</span>
                <span className="md-hit-client">{order.client_name}</span>
              </button>
            ))}
          </div>
          {err && <div className="md-status-err" role="alert">{err}</div>}
          <div className="md-modal-actions">
            <button type="button" className="md-btn md-btn-primary" disabled={!selectedOrder || !modal.machine || busy} onClick={confirmAdd}>حفظ</button>
            <button type="button" className="md-btn md-btn-flat" disabled={busy} onClick={closeAddModal}>إلغاء</button>
          </div>
          {busy && <div className="md-modal-status">جارِ الحفظ…</div>}
      </DraggableDialog>
    );
  }

  function renderEditModal() {
    const modal = editModal;
    if (!modal) return null;
    const assignment = assignments.find((a) => a.id === modal.assignmentId);
    if (!assignment) return null;
    const queue = machineQueue(assignment.machine_name);
    const index = queue.findIndex((item) => item.id === assignment.id);
    const order = orderById.get(assignment.order_id);
    return (
      <DraggableDialog
        dialogClassName="md-modal"
        headClassName="md-modal-head"
        closeClassName="ws-modal-close md-modal-close"
        ariaLabel="تعديل توزيع المكن"
        onClose={closeEditModal}
        dirty={Boolean(moveTarget) && moveTarget !== assignment.machine_name}
        onSave={confirmMove}
        title={<h3 className="md-modal-title">تعديل توزيع المكن</h3>}
      >
          <div className="md-edit-order">
            <div className="md-line md-line-num">{order?.order_number ?? assignment.order_id}</div>
            <div className="md-line">{order?.order_type || order?.productName || ""}</div>
            <div className="md-line">{order?.client_name || ""}</div>
            <div className="md-line order-creator-cell">أُضيف بواسطة: {order ? orderCreatedBy(order) : "مستخدم غير معروف"}</div>
          </div>
          <div className="md-field">
            <label>نقل إلى مكنة:</label>
            <select value={moveTarget} onChange={(e) => setMoveTarget(e.target.value)}>
              {boardMachines.map((machine) => <option key={machine} value={machine}>{machine}</option>)}
            </select>
          </div>
          <div className="md-field">
            <label>الترتيب في طابور {assignment.machine_name}:</label>
            <div className="md-reorder-row">
              <button type="button" className="md-btn" disabled={busy || index <= 0} onClick={() => reorderStep(assignment.id, -1)}>تحريك لأعلى</button>
              <button type="button" className="md-btn" disabled={busy || index >= queue.length - 1} onClick={() => reorderStep(assignment.id, 1)}>تحريك لأسفل</button>
            </div>
          </div>
          <div className="md-modal-actions">
            <button type="button" className="md-btn md-btn-primary" disabled={busy || !moveTarget || moveTarget === assignment.machine_name} onClick={confirmMove}>حفظ</button>
            <button type="button" className="md-btn md-btn-danger" disabled={busy} onClick={() => { if (!confirmRemoveMode) setConfirmRemoveMode(true); else void confirmRemove(); }}>
              {confirmRemoveMode ? "تأكيد الإزالة" : "إزالة من الجدول"}
            </button>
            <button type="button" className="md-btn md-btn-flat" disabled={busy} onClick={closeEditModal}>إلغاء</button>
          </div>
          {order?.order_number && (
            <button type="button" className="md-btn md-btn-open" disabled={busy} onClick={() => onOrderClick?.(order.id)}>فتح الأوردر</button>
          )}
          {busy && <div className="md-modal-status">جارِ الحفظ…</div>}
      </DraggableDialog>
    );
  }

  if (loading && assignments.length === 0) return <LoadingPanel />;
  if (loadError && assignments.length === 0) return <ErrorPanel message={loadError} />;

  return (
    <div className="md-screen">
      <div className="md-band">ده توزيع الشغل على المكن</div>
      {(msg || err) && (
        <div className="md-status">
          {msg && <div className="md-status-ok">{msg}</div>}
          {err && <div className="md-status-err">{err}</div>}
        </div>
      )}
      {boardMachines.length===0 && <p className="notice">لا توجد ماكينات فعالة محفوظة. يمكن للمستخدم المصرح له إضافة ماكينة من الإعدادات ← الماكينات.</p>}
      {assignments.some(a=>!knownMachines.some(m=>m.name.trim().toLowerCase()===a.machine_name.trim().toLowerCase())) && <p className="md-status-err" role="alert">توجد أوردرات نشطة مرتبطة بمكنة غير مسجلة. راجع سجل التوزيع قبل إدارة الماكينات.</p>}
      <div className="md-board-wrap">
        <table className="md-table" dir="rtl">
          <thead>
            <tr>
              {boardMachines.map((machine) => <th key={machine} className="md-head">{machine}{knownMachines.find(m=>m.name===machine)?.active===false && <small> (معطّلة — انقل الأوردرات النشطة)</small>}</th>)}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rowCount }, (_, index) => {
              const position = index + 1;
              return (
                <tr key={position}>
                  {boardMachines.map((machine) => {
                    const assignment = byMachine[machine]?.get(position);
                    const order = assignment ? orderById.get(assignment.order_id) : undefined;
                    if (assignment && order) {
                      return (
                        <td key={machine} className="md-cell md-cell-filled" data-assignment-order-id={order.id} data-machine-name={machine} data-queue-position={position} onClick={() => openEdit(assignment.id, machine)}>
                          <div className="md-cell-lines">
                            <div className="md-line md-line-num">{order.order_number}</div>
                            <div className="md-line">{order.order_type || order.productName || ""}</div>
                            <div className="md-line">{order.client_name}</div>
                            <div className="md-line order-creator-cell">أُضيف بواسطة: {orderCreatedBy(order)}</div>
                          </div>
                          <span className="md-open-hint">تعديل / نقل / إزالة</span>
                        </td>
                      );
                    }
                    if (assignment) {
                      return <td key={machine} className="md-cell md-cell-orphan">—</td>;
                    }
                    return (
                      <td key={machine} className="md-cell md-cell-empty" data-machine-name={machine} data-queue-position={position} onClick={() => openAdd(machine, position)}>
                        <span className="md-add-hint">+ إضافة</span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {renderAddModal()}
      {renderEditModal()}
    </div>
  );
}

function OrdersInfiniteList({ headers, columns, rows, total, colSpan, rowLimit, onLoadMore, empty }: {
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

function OrdersPage({ orders, setOrders, session, queue, machines = [], onCustomerClick, onOrderClick, onFinished, goToOrderId, onGoToOrderHandled, onDistribute }: { orders: Order[]; setOrders: React.Dispatch<React.SetStateAction<Order[]>>; session: Session; queue?: "worker" | "finish" | "sewing" | "printing"; machines?: MachineRecord[]; onCustomerClick?: (code: string, name: string) => void; onOrderClick?: (orderId: string) => void; onFinished?: (orderId: string) => void; goToOrderId?: string | null; onGoToOrderHandled?: () => void; onDistribute?: () => void }) {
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
    return roleOrders(session.role, nonDrafts);
  }, [orders, queue, session.role]);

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
      { key: "type", label: "النوع", cls: "ws-hd", rowSpan: 2 },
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
                    <button type="button" className="ws-cell-edit ws-hd-end" disabled={Boolean(cellSaving[`${row.id}:complete`])} onClick={() => completeProduction(row.id, "sewing")}>إنهاء</button>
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
      { key: "type", label: "النوع", cls: "ws-hd", rowSpan: 2 },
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
                    <button type="button" className="ws-cell-edit ws-hd-end" disabled={Boolean(cellSaving[`${row.id}:complete`])} onClick={() => completeProduction(row.id, "printing")}>إنهاء</button>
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
      { key: "type", label: "النوع", cls: "ws-hd" },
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
      { key: "type", label: "النوع", cls: "ws-hd", rowSpan: 2 },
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
                    <button type="button" className="ws-cell-edit" onClick={() => saveStatus(row.id, row.started ? "SENT_TO_WORKER" : "WORKER_STARTED", "started")}>{row.started ? "تم" : "بدء"}</button>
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
                    <button type="button" className="ws-cell-edit ws-hd-end" disabled={row.finished || Boolean(cellSaving[`${row.id}:finished`])} onClick={() => saveStatus(row.id, "WORKER_DONE", "finished")}>إنهاء</button>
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

// ---------------------------------------------------------------------------
// الحضور والانصراف — attendance import from the fingerprint-machine Excel export.
// ---------------------------------------------------------------------------

type AttendanceRawRow = { code: string; name: string; datetime: string; movement: string; adjusted: string; exception: string };
type AttendanceAnalysis = {
  totalRows: number;
  validPunches: number;
  invalid: Array<{ index: number; reason: string; code: string; name: string; datetime: string }>;
  months: string[];
  employees: Array<{ code: string | null; name: string; status: "new" | "existing" | "ambiguous"; punchCount: number; firstSeen: string }>;
  newEmployees: number;
  existingEmployees: number;
  ambiguousEmployees: number;
};
type AttendanceImportSummary = AttendanceAnalysis & { createdEmployees: number; insertedPunches: number; duplicatePunches: number; skippedAmbiguousPunches: number; unsetPayEmployees?: number };
type AttendanceEmployeeTotals = { id: string; code: string | null; name: string; active: boolean; first_seen: string | null; worked_days: number; worked_hours: number; first_day: string | null; last_day: string | null; pay_method?: PayMethod | null; pay_rate?: string | number | null };
type PayMethod = "hourly" | "daily" | "monthly";
const payMethodLabels: Record<PayMethod, string> = { hourly: "بالساعة", daily: "باليوم", monthly: "بالشهر" };
const payRateLabels: Record<PayMethod, string> = { hourly: "سعر الساعة", daily: "سعر اليوم", monthly: "الراتب الشهري" };
type PayrollRow = { id: string; code: string | null; name: string; payMethod: PayMethod | null; payRate: number | null; days: number; hours: number; incompleteDays: number; amount: number | null };

function PayEditor({ method, rate, onSave, submitLabel, extra }: { method: PayMethod | ""; rate: string; onSave: (method: PayMethod, rate: number) => Promise<void>; submitLabel: string; extra?: React.ReactNode }) {
  const [m, setM] = useState<PayMethod | "">(method);
  const [r, setR] = useState(rate);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (!m) { setErr("اختر طريقة الحساب"); return; }
    const n = Number(r);
    if (r.trim() === "" || !Number.isFinite(n) || n < 0) { setErr("أدخل السعر"); return; }
    setBusy(true); setErr("");
    try { await onSave(m, n); } catch (e) { setErr(e instanceof Error ? e.message : "تعذر الحفظ"); } finally { setBusy(false); }
  }
  return (
    <span className="attendance-pay-editor">
      {extra}
      <select value={m} onChange={(e) => setM(e.target.value as PayMethod | "")}>
        <option value="">طريقة الحساب…</option>
        {(Object.keys(payMethodLabels) as PayMethod[]).map((k) => <option key={k} value={k}>{payMethodLabels[k]}</option>)}
      </select>
      <input type="number" min="0" step="0.01" value={r} placeholder={m ? payRateLabels[m] : "السعر"} onChange={(e) => setR(e.target.value)} />
      <button type="button" className="primary-btn nf-btn" disabled={busy} onClick={() => void submit()}>{submitLabel}</button>
      {err && <span className="tab-confirm-error">{err}</span>}
    </span>
  );
}

/** Normalize a header cell for fuzzy column matching (handles diacritics + alef forms). */
function normalizeAttendanceHeader(value: unknown): string {
  return String(value ?? "")
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[آأإٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Map the machine's grid to typed rows. Columns are matched by header text with
 * fallbacks to the known fixed positions (رقم البصمه, —, الإسم, الميعاد, نوع الحركه,
 * الحركه المعدله, الإستثناءات), so the import still works if the header text is
 * garbled by the file's legacy encoding.
 */
function mapAttendanceRows(grid: unknown[][]): AttendanceRawRow[] {
  if (!grid.length) return [];
  const header = (grid[0] || []).map(normalizeAttendanceHeader);
  const find = (aliases: string[]) => header.findIndex((h) => h && aliases.some((a) => h.includes(a)));
  const idx = {
    code: find(["رقم البصمه", "البصمه", "code", "كود", "الرقم الوظيفي"]),
    name: find(["الاسم", "name", "الموظف"]),
    datetime: find(["الميعاد", "التاريخ", "الوقت", "date", "time"]),
    movement: find(["نوع الحركه", "الحركه", "movement", "status"]),
    adjusted: find(["الحركه المعدله", "المعدله", "adjusted"]),
    exception: find(["الاستثناءات", "exception"]),
  };
  if (idx.code < 0) idx.code = 0;
  if (idx.name < 0) idx.name = 2;
  if (idx.datetime < 0) idx.datetime = 3;
  if (idx.movement < 0) idx.movement = 4;
  if (idx.adjusted < 0) idx.adjusted = 5;
  if (idx.exception < 0) idx.exception = 6;
  const out: AttendanceRawRow[] = [];
  for (let i = 1; i < grid.length; i++) {
    const row = grid[i] || [];
    const get = (j: number) => (j >= 0 ? String(row[j] ?? "").trim() : "");
    const code = get(idx.code), name = get(idx.name), datetime = get(idx.datetime);
    if (!code && !name && !datetime) continue;
    out.push({ code, name, datetime, movement: get(idx.movement), adjusted: get(idx.adjusted), exception: get(idx.exception) });
  }
  return out;
}

function attendanceStatusLabel(status: "new" | "existing" | "ambiguous") {
  return status === "new" ? "جديد" : status === "ambiguous" ? "غير محدد" : "موجود";
}

function AddEmployeeForm({ onAdded }: { onAdded: () => void }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [nonce, setNonce] = useState(0);
  return (
    <div className="attendance-add-employee">
      <input value={name} placeholder="اسم الموظف" onChange={(e) => setName(e.target.value)} />
      <input value={code} placeholder="كود البصمة (اختياري)" onChange={(e) => setCode(e.target.value)} />
      <PayEditor key={nonce} method="" rate="" submitLabel="إضافة"
        onSave={async (m, r) => {
          if (!name.trim()) throw new Error("اكتب اسم الموظف");
          await backendJson("/api/attendance/employees", { method: "POST", body: JSON.stringify({ name: name.trim(), code: code.trim(), payMethod: m, payRate: r }) });
          setName(""); setCode(""); setNonce((n) => n + 1); onAdded();
        }} />
    </div>
  );
}

function PayrollSheet({ months, version }: { months: string[]; version: number }) {
  const [month, setMonth] = useState("");
  const [data, setData] = useState<{ employees: PayrollRow[]; total: number; unsetCount: number } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { if (!month && months.length) setMonth(months[0]); }, [months, month]);
  useEffect(() => {
    if (!month) return;
    backendJson<{ employees: PayrollRow[]; total: number; unsetCount: number }>(`/api/attendance/payroll?month=${encodeURIComponent(month)}`)
      .then((d) => { setData(d); setError(""); })
      .catch((e) => setError(e instanceof Error ? e.message : "تعذر تحميل كشف المرتبات"));
  }, [month, version]);
  return (
    <section className="panel">
      <div className="attendance-totals-head">
        <h3>كشف المرتبات</h3>
        <label className="attendance-month-select">
          <span>الشهر</span>
          <select value={month} onChange={(e) => setMonth(e.target.value)}>
            {months.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
      </div>
      {error && <p className="tab-confirm-error">{error}</p>}
      {data && data.unsetCount > 0 && <p className="attendance-warn">⚠ {formatNumber(data.unsetCount)} موظف بلا طريقة حساب (غير محتسبين في الإجمالي).</p>}
      <div className="table-wrap accounts-table">
        <table>
          <thead><tr><th>الموظف</th><th>طريقة الحساب</th><th>السعر</th><th>الأيام</th><th>الساعات</th><th>المبلغ</th></tr></thead>
          <tbody>
            {!data?.employees.length && <tr><td colSpan={6} className="muted" style={{ textAlign: "center" }}>لا توجد بيانات لهذا الشهر.</td></tr>}
            {data?.employees.map((e) => (
              <tr key={e.id}>
                <td>{e.name || e.code || "—"}{e.incompleteDays > 0 && <span className="attendance-warn"> ({formatNumber(e.incompleteDays)} بصمة ناقصة)</span>}</td>
                <td>{e.payMethod ? payMethodLabels[e.payMethod] : <span className="attendance-badge attendance-badge-ambiguous">غير محدد</span>}</td>
                <td>{e.payRate == null ? "—" : formatNumber(e.payRate)}</td>
                <td>{formatNumber(e.days)}</td>
                <td>{formatNumber(e.hours)}</td>
                <td>{e.amount == null ? "—" : formatNumber(e.amount)}</td>
              </tr>
            ))}
          </tbody>
          {data && data.employees.length > 0 && <tfoot><tr><td colSpan={5}><strong>الإجمالي</strong></td><td><strong>{formatNumber(data.total)}</strong></td></tr></tfoot>}
        </table>
      </div>
    </section>
  );
}

function AttendancePage({ session }: { session: Session }) {
  const [rows, setRows] = useState<AttendanceRawRow[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<AttendanceAnalysis | null>(null);
  const [summary, setSummary] = useState<AttendanceImportSummary | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [totals, setTotals] = useState<AttendanceEmployeeTotals[]>([]);
  const [months, setMonths] = useState<string[]>([]);
  const [month, setMonth] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const canImport = hasPermission(session, "import.export");
  const canSalaries = hasPermission(session, "salaries.view");
  const [payVersion, setPayVersion] = useState(0);
  const unsetPay = totals.filter((t) => !t.pay_method).length;

  const loadTotals = useCallback((selected: string) => {
    backendJson<{ employees: AttendanceEmployeeTotals[]; months: string[] }>(`/api/attendance/employees${selected ? `?month=${encodeURIComponent(selected)}` : ""}`)
      .then((data) => { setTotals(data.employees); setMonths(data.months); })
      .catch(() => { /* table stays empty; import still works */ });
  }, []);

  useEffect(() => { loadTotals(month); }, [month, loadTotals, summary]);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(""); setPreview(null); setSummary(null); setRows(null); setFileName("");
    setBusy(true);
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", codepage: 1256 });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: "" });
      const mapped = mapAttendanceRows(grid);
      if (!mapped.length) { setError("لم يتم العثور على صفوف حضور في الملف."); return; }
      const analysis = await backendJson<AttendanceAnalysis>("/api/attendance/preview", { method: "POST", body: JSON.stringify({ rows: mapped }) });
      setRows(mapped);
      setFileName(file.name);
      setPreview(analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر قراءة الملف.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function confirmImport() {
    if (!rows || busy) return;
    setBusy(true); setError("");
    try {
      const result = await backendJson<AttendanceImportSummary>("/api/attendance/import", { method: "POST", body: JSON.stringify({ rows }) });
      setSummary(result);
      setPreview(null); setRows(null); setFileName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر استيراد الملف.");
    } finally {
      setBusy(false);
    }
  }

  function cancelPreview() {
    setPreview(null); setRows(null); setFileName(""); setError("");
  }

  return (
    <div className="stack attendance-page">
      <section className="panel">
        <h2>الحضور والانصراف</h2>
        <p className="muted">استيراد ملف البصمة (Excel). يتم إنشاء الموظفين الجدد تلقائياً وإضافة حركات كل شهر دون تكرار عند إعادة الاستيراد.</p>
        {canImport ? (
          <div className="attendance-import">
            <label className="primary-btn nf-btn">
              <Download size={16} /> اختر ملف الحضور
              <input ref={fileRef} type="file" accept=".xls,.xlsx,.csv" hidden disabled={busy} onChange={(e) => void handleFile(e.target.files?.[0])} />
            </label>
            {fileName && <span className="muted attendance-filename">{fileName}</span>}
            {busy && <span className="muted"><Loader2 size={14} className="spin" /> جارٍ المعالجة…</span>}
          </div>
        ) : (
          <p className="tab-confirm-error">ليس لديك صلاحية استيراد بيانات الحضور.</p>
        )}
        {error && <p className="tab-confirm-error">{error}</p>}
        {summary && (
          <div className="attendance-result notice">
            تم بحمد الله الاستيراد: {formatNumber(summary.createdEmployees)} موظف جديد، {formatNumber(summary.insertedPunches)} حركة مضافة،
            {" "}{formatNumber(summary.duplicatePunches)} حركة مكررة تم تجاهلها
            {summary.skippedAmbiguousPunches > 0 && <>، {formatNumber(summary.skippedAmbiguousPunches)} حركة لأسماء غير محددة لم تُضف</>}.
            {summary.months.length > 0 && <> الأشهر: {summary.months.join("، ")}.</>}
            {canSalaries && <> تم بحمد الله احتساب المرتبات تلقائياً في كشف المرتبات بالأسفل.</>}
            {canSalaries && (summary.unsetPayEmployees ?? 0) > 0 && <strong className="attendance-warn"> حدّد طريقة الحساب لـ {formatNumber(summary.unsetPayEmployees ?? 0)} موظف.</strong>}
          </div>
        )}
      </section>

      {preview && (
        <section className="panel">
          <h3>مراجعة قبل الاستيراد</h3>
          <div className="attendance-stats">
            <span>الحركات الصالحة: <strong>{formatNumber(preview.validPunches)}</strong></span>
            <span>موظفون جدد: <strong>{formatNumber(preview.newEmployees)}</strong></span>
            <span>موظفون حاليون: <strong>{formatNumber(preview.existingEmployees)}</strong></span>
            {preview.ambiguousEmployees > 0 && <span className="attendance-warn">أسماء غير محددة: <strong>{formatNumber(preview.ambiguousEmployees)}</strong></span>}
            {preview.invalid.length > 0 && <span className="attendance-warn">صفوف غير صالحة: <strong>{formatNumber(preview.invalid.length)}</strong></span>}
            {preview.months.length > 0 && <span>الأشهر: <strong>{preview.months.join("، ")}</strong></span>}
          </div>
          <div className="table-wrap accounts-table attendance-preview-table">
            <table>
              <thead><tr><th>كود البصمة</th><th>الاسم</th><th>الحالة</th><th>عدد الحركات</th><th>أول ظهور</th></tr></thead>
              <tbody>
                {preview.employees.map((emp, i) => (
                  <tr key={`${emp.code ?? "n"}-${i}`} className={emp.status === "ambiguous" ? "attendance-row-warn" : undefined}>
                    <td>{emp.code || "—"}</td>
                    <td>{emp.name || "—"}</td>
                    <td><span className={`attendance-badge attendance-badge-${emp.status}`}>{attendanceStatusLabel(emp.status)}</span></td>
                    <td>{formatNumber(emp.punchCount)}</td>
                    <td>{emp.firstSeen || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {preview.invalid.length > 0 && (
            <details className="attendance-invalid">
              <summary>صفوف غير صالحة ({formatNumber(preview.invalid.length)})</summary>
              <ul>
                {preview.invalid.slice(0, 50).map((row) => (
                  <li key={row.index}>سطر {row.index + 2}: {row.reason} — {[row.code, row.name, row.datetime].filter(Boolean).join(" · ") || "فارغ"}</li>
                ))}
                {preview.invalid.length > 50 && <li>… و{formatNumber(preview.invalid.length - 50)} أخرى</li>}
              </ul>
            </details>
          )}
          <div className="nf-actionbar">
            <button type="button" className="primary-btn nf-btn" disabled={busy} onClick={() => void confirmImport()}><Save size={16} /> {busy ? "جارٍ الاستيراد…" : "تأكيد الاستيراد"}</button>
            <button type="button" className="ghost-btn nf-btn" disabled={busy} onClick={cancelPreview}><X size={16} /> إلغاء</button>
          </div>
        </section>
      )}

      {canSalaries && canImport && (
        <section className="panel">
          <h3>إضافة موظف</h3>
          <AddEmployeeForm onAdded={() => { loadTotals(month); setPayVersion((v) => v + 1); }} />
        </section>
      )}

      {canSalaries && (
        <PayrollSheet months={months} version={payVersion} />
      )}

      <section className="panel">
        <div className="attendance-totals-head">
          <h3>سجل الموظفين وأيام/ساعات العمل</h3>
          {canSalaries && unsetPay > 0 && <span className="attendance-warn">⚠ {formatNumber(unsetPay)} موظف بدون طريقة حساب — لن يُحسب لهم مرتب حتى تحددها</span>}
          <label className="attendance-month-select">
            <span>الشهر</span>
            <select value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="">كل الأشهر (تراكمي)</option>
              {months.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
        </div>
        <div className="table-wrap accounts-table">
          <table>
            <thead><tr><th>كود البصمة</th><th>الاسم</th><th>أيام العمل</th><th>ساعات العمل</th><th>أول يوم</th><th>آخر يوم</th>{canSalaries && <th>طريقة الحساب</th>}</tr></thead>
            <tbody>
              {totals.length === 0 && <tr><td colSpan={canSalaries ? 7 : 6} className="muted" style={{ textAlign: "center" }}>لا توجد بيانات حضور بعد.</td></tr>}
              {totals.map((emp) => (
                <tr key={emp.id}>
                  <td>{emp.code || "—"}</td>
                  <td>{emp.name || "—"}</td>
                  <td>{formatNumber(emp.worked_days)}</td>
                  <td>{formatNumber(Math.round(Number(emp.worked_hours) * 100) / 100)}</td>
                  <td>{emp.first_day || "—"}</td>
                  <td>{emp.last_day || "—"}</td>
                  {canSalaries && (
                    <td>
                      {!emp.pay_method && <span className="attendance-badge attendance-badge-ambiguous">غير محدد</span>}
                      <PayEditor key={`${emp.id}-${emp.pay_method}-${emp.pay_rate}`} method={emp.pay_method ?? ""} rate={emp.pay_rate == null ? "" : String(Number(emp.pay_rate))} submitLabel="حفظ"
                        onSave={async (m, r) => { await backendJson(`/api/attendance/employees/${emp.id}/pay`, { method: "PATCH", body: JSON.stringify({ payMethod: m, payRate: r }) }); loadTotals(month); setPayVersion((v) => v + 1); }} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function ImportExport({ orders, setOrders, session }: { orders: Order[]; setOrders: React.Dispatch<React.SetStateAction<Order[]>>; session: Session }) {
  const [summary, setSummary] = useState("");

  function exportRows(rows: Order[], filename: string) {
    const data = rows.map((order) => Object.fromEntries((Object.keys(arabicColumns) as Array<keyof Order>).map((key) => [arabicColumns[key], order[key]])));
    const sheet = XLSX.utils.json_to_sheet(data);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Zunion Orders");
    XLSX.writeFile(book, filename);
    addAudit(session, "ORDERS_EXPORTED", "orders", undefined, undefined, { filename, rows: rows.length });
  }

  async function importFile(file?: File) {
    if (!file) return;
    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, string | number>>(sheet, { defval: "" });
    const errors: string[] = [];
    const imported = rows.flatMap((row, index) => {
      const order = rowToOrder(row);
      if (!order.order_number || !order.client_name || !order.phone) {
        errors.push(`صف ${index + 2}: رقم الأوردر واسم العميل ورقم التليفون مطلوبة.`);
        return [];
      }
      return [order];
    });
    setOrders((current) => [...imported, ...current]);
    addAudit(session, "ORDERS_IMPORTED", "orders", undefined, undefined, { imported: imported.length, skipped: errors.length });
    setSummary(`تم بحمد الله استيراد ${imported.length} صف. تم تخطي ${errors.length} صف. ${errors.slice(0, 3).join(" ")}`);
  }

  return (
    <section className="panel">
      <h2>الاستيراد والتصدير</h2>
      <div className="import-actions">
        <label className="primary-btn file-btn">Import Excel<input type="file" accept=".xlsx,.xls" onChange={(event) => importFile(event.target.files?.[0])} /></label>
        <button className="ghost-btn" onClick={() => exportRows(orders, "zunion-orders-all.xlsx")}>Export Excel</button>
        <button className="ghost-btn" onClick={() => exportRows(orders.filter((order) => order.order_status !== "تم التسليم"), "zunion-orders-active.xlsx")}>Export Filtered Active</button>
      </div>
      {summary && <div className="notice">{summary}</div>}
      <p className="muted">يحافظ التصدير على أسماء الأعمدة العربية ويضيف كل الحسابات المالية المحسوبة.</p>
    </section>
  );
}

function CustomerAccounts({ orders, customers: savedCustomers, session, parties = [], onCustomerClick, onOrderClick }: { orders: Order[]; customers: Customer[]; session: Session; setOrders?: React.Dispatch<React.SetStateAction<Order[]>>; parties?: Party[]; onCustomerClick?: (customerId: string, name: string) => void; onOrderClick?: (orderId: string) => void }) {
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

function AddCustomerPage({ customers, setCustomers, session, parties = [], canManageParties = false, onCreateParty, onUpdateParty, onDirtyChange, registerActions }: { customers: Customer[]; setCustomers: React.Dispatch<React.SetStateAction<Customer[]>>; session: Session; parties?: Party[]; canManageParties?: boolean; onCreateParty?: (name: string) => Promise<void> | void; onUpdateParty?: (id: string, changes: { name?: string; active?: boolean }) => Promise<void> | void; tabId?: string; onDirtyChange?: (dirty: boolean) => void; registerActions?: (actions: { saveForClose: () => Promise<boolean> } | null) => void }) {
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

function SearchPage({ orders, setOrders, session, onCustomerClick, onOrderClick, goToOrderId, onGoToOrderHandled }: { orders: Order[]; setOrders: React.Dispatch<React.SetStateAction<Order[]>>; session: Session; onCustomerClick?: (code: string, name: string) => void; onOrderClick?: (orderId: string) => void; goToOrderId?: string | null; onGoToOrderHandled?: () => void }) {
  return <OrdersPage orders={orders} setOrders={setOrders} session={session} goToOrderId={goToOrderId} onGoToOrderHandled={onGoToOrderHandled} onCustomerClick={onCustomerClick} onOrderClick={onOrderClick} />;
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

function FinancePageModern({ session, period, onOrderClick }: { session: Session; period: string; onOrderClick?:(id:string)=>void }) {
  const month = period;
  const [formOpen,setFormOpen]=useState(false);
  const [account, setAccount] = useState("");
  const [transactionType, setTransactionType] = useState<"مصروف" | "إيراد">("مصروف");
  const [formDate, setFormDate] = useState(`${period}-01`);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState(0);
  const [expenseType, setExpenseType] = useState("");
  const [selectedAccount, setSelectedAccount] = useState("");
  const [catalogSources,setCatalogSources]=useState<FinancialIdentity[]>([]);
  const [itemName,setItemName]=useState('');
  const [itemQuantity,setItemQuantity]=useState('');
  const [itemPrice,setItemPrice]=useState('');
  const [payerName,setPayerName]=useState('');
  const [financialOrder,setFinancialOrder]=useState<FinancialOrderOption|null>(null);
  const [saving,setSaving] = useState(false);
  const savingRef=useRef(false);
  const requestRef=useRef<{payload:string;key:string}|null>(null);
  const [offset,setOffset]=useState(0);
  const [data, setData] = useState<{ incomeTotal: number; expenseTotal: number; netTotal: number; transactions: DbTransaction[]; total:number; sources:Array<{name:string;net:string}> } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [year, selectedMonth] = month.split("-").map(Number);
  const canPrintFinance = hasPermission(session, "expenses.print") || hasPermission(session, "revenues.print");

  useEffect(()=>{
    const controller=new AbortController();
    const load=()=>fetch('/api/finance/payment-sources',{credentials:'include',signal:controller.signal}).then(async response=>{if(!response.ok)throw Error('تعذر تحميل مصادر الدفع المسجلة');const result=await response.json();setCatalogSources(result.sources);}).catch(err=>{if(!controller.signal.aborted)setError(err.message);});
    void load();window.addEventListener('finance-catalog-changed',load);
    return()=>{controller.abort();window.removeEventListener('finance-catalog-changed',load);};
  },[]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getMonthlyFinancialStats(selectedMonth, year, account, offset)
      .then((stats) => { if (active) setData(stats); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "تعذر تحميل البيانات."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [account, selectedMonth, year, reloadKey, offset]);

  useEffect(()=>{
    const refresh=()=>setReloadKey(k=>k+1);
    window.addEventListener("finance-changed",refresh);
    return ()=>window.removeEventListener("finance-changed",refresh);
  },[]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if(savingRef.current)return;
    savingRef.current=true;setSaving(true);
    setNotice("");
    setError("");
    try {
      const input = {
        transaction_type: transactionType,
        date: formDate,
        description,
        amount: Number(amount || 0),
        expense_type: expenseType || transactionType,
        account_destination: selectedAccount,
        ...(catalogSources.find(source=>source.name===selectedAccount)?{payment_source_id:catalogSources.find(source=>source.name===selectedAccount)!.id}:{}),
        ...(itemName?{item_name:itemName}:{}),
        ...(payerName?{from_name:payerName}:{}),
        ...(financialOrder?{backend_order_id:financialOrder.id}:{}),
        ...(itemQuantity!==''?{quantity:Number(itemQuantity)}:{}),
        ...(itemPrice!==''?{unit_price:Number(itemPrice)}:{}),
        added_by: session.username || session.fullName || session.email,
      };
      const serialized=JSON.stringify(input);
      // Preserve the logical draft's key even if it is edited after an uncertain
      // response. The server can then detect an already-persisted older payload.
      if(!requestRef.current)requestRef.current={payload:serialized,key:crypto.randomUUID()};
      await createTransaction({...input,client_key:requestRef.current.key});
      requestRef.current=null;
      addAudit(session, transactionType === "مصروف" ? "EXPENSE_ADDED" : "INCOME_ADDED", "transactions", undefined, undefined, { transactionType, amount, selectedAccount });
      setDescription("");
      setAmount(0);
      setExpenseType("");
      setItemName('');setItemQuantity('');setItemPrice('');
      setPayerName('');setFinancialOrder(null);
      setNotice("تم حفظ المعاملة بحمد الله");
      setFormOpen(false);
      setReloadKey((key) => key + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر حفظ المعاملة.");
    } finally {savingRef.current=false;setSaving(false);}
  }

  function printTransaction(record: DbTransaction) {
    printDocument("طباعة معاملة", printableRecord([
      ["التاريخ", formatDateArabic(record.date)],
      ["نوع المصروف", record.expense_type || record.transaction_type || record.kind || "-"],
      ["البيان", record.description || "-"],
      ["المبلغ", formatMoney(record.amount ?? record.value ?? record.total)],
      ["الحساب / الوجهة", record.account_destination || "-"],
      ["اسم العميل", record.customer_name || "-"],
      ["رقم التفصيل", record.detail_number || "-"],
      ["المضاف", record.added_by || "-"],
      ["تاريخ الإضافة", formatDateArabic(record.created_at)],
    ]), session);
  }

  function printAllTransactions() {
    if (!data) return;
    printDocument("طباعة صفحة المعاملات المالية", [
      printableRecord([
        ["الشهر", month],
        ["الحساب / الوجهة", account || "كل الحسابات"],
        ["إجمالي الإيرادات", formatMoney(data.incomeTotal)],
        ["إجمالي المصروفات", formatMoney(data.expenseTotal)],
        ["الصافي", formatMoney(data.netTotal)],
      ]),
      printableTable(
        ["التاريخ", "نوع المصروف", "البيان", "المبلغ", "الحساب / الوجهة", "اسم العميل", "رقم التفصيل", "المضاف", "تاريخ الإضافة"],
        data.transactions.map((record) => [formatDateArabic(record.date), record.expense_type || record.transaction_type || record.kind || "-", record.description || "-", formatMoney(record.amount ?? record.value ?? record.total), record.account_destination || "-", record.customer_name || "-", record.detail_number || "-", record.added_by || "-", formatDateArabic(record.created_at)])
      ),
    ].join(""), session, "landscape");
  }

  if (loading && !data) return <LoadingPanel />;
  if (!data) return <ErrorPanel message={error || "تعذر تحميل البيانات."} />;

  const financialSources=[...data.sources,...catalogSources.filter(source=>!data.sources.some(existing=>existing.name===source.name)).map(source=>({name:source.name,net:'0.00'}))];
  return <div className="stack finance-screen finance-reference">
    {loading&&<p role="status">جارٍ تحديث البيانات...</p>}
    {notice&&<p className="success-note" role="status">{notice}</p>}
    {error&&<p className="notice" role="alert">{error}</p>}
    <FinanceReferenceDashboard data={{...data,sources:financialSources}} period={period} canIncome={hasPermission(session,"revenues.create")} canExpense={hasPermission(session,"expenses.create")} sourceAction={(hasPermission(session,'revenues.create')||hasPermission(session,'expenses.create'))&&<FinanceCatalogAdd kind="payment-sources" onSaved={record=>{setCatalogSources(previous=>previous.some(source=>source.id===record.id)?previous:[...previous,record]);setSelectedAccount(record.name);}} />} onAdd={kind=>{setTransactionType(kind);setFormOpen(true);}}>
      <div className="finance-toolbar"><button disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-100))}>السابق</button><span>{data.total?offset+1:0} — {Math.min(offset+100,data.total)} / {data.total}</span><button disabled={offset+100>=data.total} onClick={()=>setOffset(offset+100)}>التالي</button>{canPrintFinance&&<button className="ghost-btn" onClick={printAllTransactions}>طباعة الصفحة</button>}<label>مصدر الدفع<select value={account} onChange={e=>{setAccount(e.target.value);setOffset(0);}}><option value="">الكل</option>{financialSources.map(source=><option key={source.name}>{source.name}</option>)}</select></label></div>
    </FinanceReferenceDashboard>
    {formOpen&&<DraggableDialog modal portal overlayClassName="finance-lock-overlay" dialogClassName="fr-entry-dialog" headClassName="finance-window-head" title={<h2>{transactionType==="إيراد"?"إضافة إيراد":"إضافة مصروف"}</h2>} ariaLabel={transactionType==="إيراد"?"إضافة إيراد":"إضافة مصروف"} closeDisabled={saving} onClose={()=>setFormOpen(false)}>
<section className="panel finance-form-card">
        <div className="panel-head">
          <h2>إضافة معاملة جديدة</h2>
          <div className="finance-type-actions">
            <button disabled={!hasPermission(session,"expenses.create") || saving} type="button" className={transactionType === "مصروف" ? "primary-btn compact" : "ghost-btn compact"} onClick={() => setTransactionType("مصروف")}>إضافة مصروف</button>
            <button disabled={!hasPermission(session,"revenues.create") || saving} type="button" className={transactionType === "إيراد" ? "success-btn compact" : "ghost-btn compact"} onClick={() => setTransactionType("إيراد")}>إضافة إيراد</button>
          </div>
        </div>
        <form onSubmit={submit} className="finance-form"><fieldset disabled={saving} className="finance-fields">
          <label>نوع المصروف
            <select value={expenseType} onChange={(event) => setExpenseType(event.target.value)}>
              <option value="">اختر نوع المصروف</option>
              {["شراء خامات","سلف","مكافآت","مصاريف نثرية"].map(name=><option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label>المبلغ *
            <input type="number" min="0.01" max="1000000000" step="0.01" value={amount} onChange={(event) => setAmount(Number(event.target.value))} placeholder="0.00" required />
          </label>
          <label>البيان / الوصف
            <input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="اكتب البيان أو الوصف" />
          </label>
          <label>الصنف<input maxLength={150} value={itemName} onChange={event=>setItemName(event.target.value)} /></label>
          {transactionType==='إيراد'&&<label>من<input maxLength={150} value={payerName} onChange={event=>setPayerName(event.target.value)} /></label>}
          {hasPermission(session,'orders.view')&&<FinancialOrderPicker value={financialOrder} onChange={setFinancialOrder} />}
          <label>العدد<input type="number" min="1" step="1" value={itemQuantity} onChange={event=>{setItemQuantity(event.target.value);if(event.target.value&&itemPrice)setAmount(Number((Number(event.target.value)*Number(itemPrice)).toFixed(2)));}} /></label>
          <label>سعر الوحدة<input type="number" min="0" step="0.01" value={itemPrice} onChange={event=>{setItemPrice(event.target.value);if(event.target.value&&itemQuantity)setAmount(Number((Number(event.target.value)*Number(itemQuantity)).toFixed(2)));}} /></label>
          <label>التاريخ *
            <input className={`date-input ${formDate ? "has-value" : "empty"}`} type="date" min={`${month}-01`} max={`${month}-${new Date(year,selectedMonth,0).getDate()}`} value={formDate} onChange={(event) => setFormDate(event.target.value)} required />
          </label>
          <div className="finance-account-select">
            <span>الحساب / الوجهة *</span><input value={selectedAccount} onChange={e=>setSelectedAccount(e.target.value)} maxLength={100} required placeholder="اسم مصدر الدفع" disabled={saving} />
            <div className="account-buttons">
              {financialSources.map(({name}) => (
                <button key={name} type="button" className={selectedAccount === name ? "account-active" : ""} onClick={() => setSelectedAccount(name)}>{name}</button>
              ))}
            </div>
          </div>
          <div className="finance-save-row">
            <button disabled={saving || !hasPermission(session,transactionType==="إيراد"?"revenues.create":"expenses.create")} className="primary-btn" type="submit">{saving?"جارٍ الحفظ...":"حفظ المعاملة"}</button>
            <button className="zl-btn-ghost" type="button" onClick={() => setFormOpen(false)}>إلغاء</button>
          </div>
        </fieldset></form>
        {notice && <p className="success-note">{notice}</p>}
        {error && <p className="notice">{error}</p>}
      </section>


    </DraggableDialog>}
  </div>;
}

function ReportsPage({ session }: { session: Session }) {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [data, setData] = useState<ReportsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [year, selectedMonth] = month.split("-").map(Number);
  const canPrintReports = hasPermission(session, "reports.print");

  useEffect(() => {
    let active = true;
    setLoading(true);
    getReportsData(selectedMonth, year)
      .then((stats) => { if (active) setData(stats); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "تعذر تحميل التقارير."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [selectedMonth, year]);

  if (loading) return <LoadingPanel />;
  if (error || !data) return <ErrorPanel message={error || "تعذر تحميل البيانات."} />;

  function printReports() {
    if (!data) return;
    printDocument("طباعة التقارير", [
      printableRecord([
        ["الشهر", month],
        ["الإيرادات", formatMoney(data.incomeTotal)],
        ["المصروفات", formatMoney(data.expenseTotal)],
        ["الصافي", formatMoney(data.netTotal)],
      ]),
      printableTable(
        ["الشهر", "إيرادات", "مصروفات", "صافي"],
        data.monthlyRows.map((row) => [row.month, formatMoney(row.income), formatMoney(row.expense), formatMoney(row.net)])
      ),
    ].join(""), undefined, "landscape");
  }

  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-head"><h2>التقارير</h2><div className="inline-actions">{canPrintReports && <button className="ghost-btn compact" type="button" onClick={printReports}>طباعة الكل</button>}<input type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></div></div>
        <div className="stats-grid"><StatCard title="الإيرادات" value={formatMoney(data.incomeTotal)} /><StatCard title="المصروفات" value={formatMoney(data.expenseTotal)} tone="danger" /><StatCard title="الصافي" value={formatMoney(data.netTotal)} /></div>
      </section>
      <section className="panel dashboard-grid">
        <div className="donut-card"><div className="donut-ring" /><strong>{formatMoney(data.netTotal)}</strong><span>الصافي</span></div>
        <div className="table-wrap accounts-table"><table><thead><tr><th>الشهر</th><th>إيرادات</th><th>مصروفات</th><th>صافي</th></tr></thead><tbody>
          {data.monthlyRows.length === 0 && <EmptyRow colSpan={4} />}
          {data.monthlyRows.map((row) => <tr key={row.month}><td>{row.month}</td><td>{formatMoney(row.income)}</td><td>{formatMoney(row.expense)}</td><td>{formatMoney(row.net)}</td></tr>)}
        </tbody></table></div>
      </section>
    </div>
  );
}

function AuditLog() {
  const rows = loadAudit();
  return (
    <section className="panel">
      <h2>سجل العمليات</h2>
      <div className="table-wrap audit-table">
        <table>
          <thead><tr>{["التاريخ", "المستخدم", "الدور", "الإجراء", "النوع", "ID"].map((head) => <th key={head}>{head}</th>)}</tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id}><td>{formatDateTimeEnglish(row.created_at)}</td><td className="email-cell"><EmailText email={row.user_email} /></td><td>{roleLabel(row.user_role)}</td><td>{row.action}</td><td>{row.entity_type}</td><td>{row.entity_id}</td></tr>)}</tbody>
        </table>
      </div>
      {rows.length === 0 && <p className="muted">لا توجد عمليات مسجلة بعد.</p>}
    </section>
  );
}

function rowToOrder(row: Record<string, string | number>): Order {
  const pick = (...names: string[]) => names.map((name) => row[name]).find((value) => value !== undefined && value !== "") ?? "";
  const now = new Date().toISOString();
  return calculate({
    ...emptyOrder,
    id: createId(),
    order_number: String(pick("رقم الأوردر", "order_number")),
    source_person: String(pick("الطرف", "source_person")),
    client_name: String(pick("اسم العميل", "client_name")),
    client_code: String(pick("كود العميل", "client_code")),
    phone: String(pick("رقم التليفون", "phone")),
    delivery_date: excelDate(pick("تاريخ التسليم", "delivery_date")),
    price: Number(pick("السعر", "price") || 0),
    quantity: Number(pick("العدد", "quantity") || 1),
    paid: Number(pick("المدفوع", "paid") || 0),
    old_balance: Number(pick("حساب قديم", "old_balance") || 0),
    order_type: String(pick("النوع", "order_type")),
    materialsStatus: normalizeMaterialsStatus(pick("الخامات", "materialsStatus", "materials_status")),
    logo_status: String(pick("اللوجو", "logo_status") || "غير موجود"),
    quality_notes: String(pick("الجودة", "quality_notes")),
    operation_status: String(pick("التشغيل", "operation_status")),
    finishing_status: String(pick("التشطيب", "finishing_status")),
    order_status: (String(pick("الحالة", "order_status") || "جديد") as OrderStatus),
    workStage: normalizeWorkStage(pick("مرحلة الشغل", "workStage", "workflow_stage", "الحالة", "order_status")),
    client_message: String(pick("الرسالة", "client_message")),
    notes: String(pick("ملاحظات", "notes")),
    created_at: now,
    updated_at: now,
  });
}

function excelDate(value: string | number) {
  if (typeof value === "number") {
    const date = XLSX.SSF.parse_date_code(value);
    return date ? `${date.y}-${String(date.m).padStart(2, "0")}-${String(date.d).padStart(2, "0")}` : "";
  }
  return String(value || "").slice(0, 10);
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

function ProductManagerPage({ products, setProducts, session }: { products: Product[]; setProducts: React.Dispatch<React.SetStateAction<Product[]>>; session: Session }) {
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
function ProductsListPage({ products, setProducts, session }: { products: Product[]; setProducts: React.Dispatch<React.SetStateAction<Product[]>>; session: Session }) {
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

const archiveTypeOptions = [...LEGACY_ORDER_TYPES.slice(0, 1), ...ORDER_TYPE_OPTIONS.slice(0, 2), ...LEGACY_ORDER_TYPES.slice(1), ...ORDER_TYPE_OPTIONS.slice(2)];

type ArchiveFilters = {
  orderNumber: string;
  customer: string;
  type: string;
  from: string;
  to: string;
};

const emptyArchiveFilters: ArchiveFilters = { orderNumber: "", customer: "", type: "", from: "", to: "" };

/**
 * Archive of finished orders. Rows come from /api/orders/archive, which only
 * returns orders whose work_stage is "completed" — the same rule the rest of the
 * app uses to call an order finished — so no local filtering decides what counts
 * as archived. Filters are sent to the server, which matches them against the
 * whole database rather than only the rows already loaded here.
 */
function ArchivePage({ customers, setOrders, session, setView, onCustomerClick, onOrderClick }: {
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

function UnderConstructionPanel({ title }: { title: string }) {
  return (
    <section className="panel">
      <div className="panel-head"><h2>{title}</h2></div>
      <p className="muted">هذه الصفحة غير متاحة بعد.</p>
    </section>
  );
}

type SidebarItemConfig = {
  id: View | string;
  label: string;
  visible: boolean;
  icon: LucideIcon;
  splitParent?: boolean;
  children?: SidebarItemConfig[];
};

function SidebarItemButton({ item, active, onSelect }: { item: SidebarItemConfig; active: boolean; onSelect: (view: View) => void }) {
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

function Sidebar({ items, activeView, drawerOpen, onSelect, onLogout, logoutBusy, onCloseDrawer }: {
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
        <button type="button" className="sidebar-close" aria-label="إغلاق القائمة" onClick={onCloseDrawer}><X size={22} /></button>
        <button type="button" className="hamburger-btn sidebar-hamburger" aria-label="إغلاق القائمة" aria-expanded={drawerOpen} aria-controls="zunion-sidebar" onClick={onCloseDrawer}><Menu size={24} /></button>
        <div className="sidebar-logo-button">
          <BrandLogo className="sidebar-logo" />
        </div>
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

const knownViews: View[] = ["dashboard", "orders", "new", "editOrder", "drafts", "draftEdit", "addCustomer", "addProduct", "products", "search", "worker", "machineDist", "finish", "print", "sewing", "archive", "customers", "customerAccounts", "customerLedger", "finance", "reports", "audit", "import", "attendance", "alerts", "purchases", "stock", "settings", "menu"];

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
        ],
      },
      {
        id: "operation", label: "تشغيل", visible: true, icon: Cog,
        children: [
          { id: "worker", label: "تشغيل تطريز", visible: true, icon: Cog },
          { id: "print", label: "طباعه", visible: true, icon: Printer },
          { id: "sewing", label: "خياطه", visible: true, icon: Scissors },
          { id: "archive", label: "أرشيف", visible: true, icon: Archive },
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
        return <OrdersPage orders={orders} setOrders={setOrders} session={session} onCustomerClick={(code, name) => setCustomerDrawer({ code, name })} onOrderClick={onOrderNumberClickTracking} />;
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
        return <ArchivePage customers={customers} setOrders={setOrders} session={session} setView={(next) => openView(next)} onCustomerClick={(code, name) => setCustomerDrawer({ code, name })} onOrderClick={onOrderNumberClick} />;
      case "customers":
        return <CustomerAccounts orders={orders} customers={customers} session={session} setOrders={setOrders} parties={parties} onCustomerClick={(id) => { if (id && canAccessView(session, "customerLedger")) openView("customerLedger", id); }} onOrderClick={onOrderNumberClick} />;
      case "customerLedger":
        return <CustomerLedgerPage customers={customers} parties={parties.filter((item) => item.active).map((item) => item.name)} session={session} initialCustomerId={tab.recordId} onOrderClick={onOrderNumberClick} />;
      case "customerAccounts":
        return <CustomerAccountsPage orders={orders} customers={customers} session={session} onOrderClick={onOrderNumberClick} />;
      case "finance":
        return <FinancialWorkspaces onOrderClick={onOrderNumberClick} renderTransactions={(period,permissions)=><FinancePageModern period={period} onOrderClick={onOrderNumberClick} session={{...session,permissions:permissions as PermissionKey[]}} />} renderCustomer={(period,permissions)=><CustomerLedgerPage workspacePeriod={period} permissions={permissions} customers={customers} parties={parties.filter(item=>item.active).map(item=>item.name)} session={session} onOrderClick={onOrderNumberClick} />} />;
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
