import { PopupWindowControls } from "../components/PopupWindowControls";
import { useEffect, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import { Banknote, CircleDollarSign, ClipboardList, Cog, Eye, Image, ImageOff, KeyRound, Loader2, PackagePlus, Paintbrush, Receipt, RefreshCw, Search, Send, Truck, UserPlus, Users, Wallet, WalletCards, type LucideIcon } from "lucide-react";
import { formatDateTimeEnglish, normalizeDigitsToEnglish } from "../utils/formatters";
import { type DbOrder } from "../services/statsService";
import { allPermissionKeys, roleDefaultPermissions, type PermissionKey } from "../../shared/permissions";

export type OrderStatus = "جديد" | "في التشغيل" | "في التشطيب" | "جاهز" | "تم التسليم" | "مشكلة جودة" | "متأخر";

export type WorkflowStage = "أوردر جديد" | "يروح للتشغيل" | "التشغيل" | "يروح للتشطيب" | "التشطيب" | "الشغل جاهز" | "تم التسليم";

export type WorkStage = "new" | "operation" | "finishing" | "completed" | "cancelled";

export type View = "stock" | "purchases" | "dashboard" | "orders" | "new" | "editOrder" | "drafts" | "draftEdit" | "addCustomer" | "addProduct" | "products" | "search" | "worker" | "machineDist" | "finish" | "print" | "sewing" | "archive" | "customers" | "customerAccounts" | "customerLedger" | "finance" | "reports" | "audit" | "import" | "attendance" | "alerts" | "settings" | "menu" | "image";

export type Role = string;

export type Session = { email: string; username?: string; fullName?: string; role: Role; expiresAt: string; loggedInAt: string; mustChangePassword?: boolean; tokenVersion?: number; permissions?: PermissionKey[] };

export type OrderItem = {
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

export type OperationItem = {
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

export type Customer = {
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

export type Product = {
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

export type AuditEntry = {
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

export type Order = {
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

export const auditKey = "zunion-local-audit-v1";

export const managedUsersKey = "zunion-managed-users-v1";

export const managedRolesKey = "zunion-managed-roles-v1";

export type MachineRecord = { id: string; name: string; position: number; active: boolean };

export type Party = { id: string; name: string; position: number; active: boolean };

export type PermissionOverride = { allow: PermissionKey[]; deny: PermissionKey[] };

export type ManagedUser = {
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

export type ManagedRole = {
  id: string;
  name: string;
  description: string;
  status: "active" | "inactive";
  permissions: PermissionKey[];
  isSystemRole: boolean;
  createdAt: string;
  updatedAt: string;
};

export const localUsers: Record<string, { fullName: string; role: Role; password: string; email: string; mustChangePassword: boolean }> = {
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

export function seedRoles(): ManagedRole[] {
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

export function seedManagedUsers(): ManagedUser[] {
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

export function loadManagedRoles(): ManagedRole[] {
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

export function loadManagedUsers(): ManagedUser[] {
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

export function resolvePermissionsForSession(session: Session | null, roles = loadManagedRoles(), users = loadManagedUsers()): Set<PermissionKey> {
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

export function hasPermission(session: Session | null, key: PermissionKey) {
  return resolvePermissionsForSession(session).has(key);
}

export const routePermissions: Partial<Record<View, PermissionKey>> = {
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
export function limitedToSectionsOnly(session: Session | null) {
  const any = (prefix: string) => allPermissionKeys.some((key) => key.startsWith(prefix) && hasPermission(session, key));
  const data: PermissionKey[] = ["orders.view", "orders.open", "orders.openFinishing", "orders.create", "operation.view", "finishing.view", "customers.view", "dailyAccounts.view", "salaries.view", "reports.view", "users.view", "roles.view", "audit.view"];
  return (any("purchases.") || any("stock.")) && !data.some((key) => hasPermission(session, key));
}

export function canAccessView(session: Session | null, view: View) {
  // Opening one order from the production screens needs only «orders.open»; the full orders list still needs «orders.view».
  if (view === "editOrder") return hasPermission(session, "orders.view") || hasPermission(session, "orders.open") || hasPermission(session, "orders.openFinishing");
  if (view === "archive") return hasPermission(session, "operation.view") || hasPermission(session, "orders.view");
  const key = routePermissions[view];
  return !key || hasPermission(session, key);
}

export function firstAllowedView(session: Session | null): View {
  for (const view of knownViews) {
    if (canAccessView(session, view)) return view;
  }
  return "dashboard";
}

export const workStageLabels: Record<WorkStage, string> = {
  new: "أوردر جديد",
  operation: "التشغيل",
  finishing: "التشطيب",
  completed: "مكتمل",
  cancelled: "ملغي",
};

export function normalizeWorkStage(value: unknown): WorkStage {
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

export function stageLabel(stage: WorkStage) {
  return workStageLabels[stage];
}

export function normalizeMaterialsStatus(value: unknown) {
  const raw = String(value ?? "").trim();
  if (raw === "available" || raw === "موجود" || raw === "متوفرة") return "available";
  if (raw === "unavailable" || raw === "غير موجود" || raw === "غير متوفرة") return "unavailable";
  return "";
}

export function orderStatusLabel(order: { draft?: boolean; order_status: OrderStatus }) {
  if (order.draft) return "مسودة";
  return order.order_status;
}

export function stageToStatus(stage: WorkStage): OrderStatus {
  if (stage === "operation") return "في التشغيل";
  if (stage === "finishing") return "في التشطيب";
  if (stage === "completed") return "تم التسليم";
  if (stage === "cancelled") return "متأخر";
  return "جديد";
}

export function createId() {
  return globalThis.crypto?.randomUUID?.() ?? `order-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function partyPrefix(value: string) {
  const normalized = value.trim();
  if (normalized.includes("أحمد") || normalized.includes("احمد")) return "A";
  if (normalized.includes("حسن")) return "H";
  if (normalized.includes("خليفة")) return "K";
  return "C";
}

export function nextCustomerCode(customers: Customer[], party: string) {
  const prefix = partyPrefix(party);
  const next = customers
    .map((customer) => customer.client_code)
    .filter((code) => code.startsWith(`${prefix}-`))
    .map((code) => Number(code.split("-")[1] || 0))
    .reduce((max, value) => Math.max(max, Number.isFinite(value) ? value : 0), 0) + 1;
  return `${prefix}-${String(next).padStart(4, "0")}`;
}

export function loadAudit(): AuditEntry[] {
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

export function compactAuditValue(value: unknown, depth = 0): unknown {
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

export const maxAuditEntries = 200;

export const maxAuditBytes = 500 * 1024;

export function addAudit(session: Session | null, action: string, entityType: string, entityId?: string, oldValue?: unknown, newValue?: unknown) {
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

export function escapeHtml(value: unknown) {
  return normalizeDigitsToEnglish(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#039;" }[char] || char));}

export function isEmailValue(value: unknown) {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function EmailText({ email, mode = "truncate", className = "", showTooltip = true }: { email?: string | null; mode?: "truncate" | "wrap"; className?: string; showTooltip?: boolean }) {
  const value = String(email || "").trim();
  return (
    <span className={`email-text ${mode === "wrap" ? "email-text--wrap" : ""} ${className}`.trim()} title={showTooltip ? value : undefined}>
      {value || "—"}
    </span>
  );
}

export function printableCell(value: unknown) {
  const escaped = escapeHtml(value);
  return isEmailValue(value) ? `<span class="email-text">${escaped}</span>` : escaped;
}

export const clipboardImageTypes = ["image/png", "image/jpeg", "image/webp"];

export function safeClipboardFileName(type: string) {
  const extension = type.includes("jpeg") ? "jpg" : type.includes("webp") ? "webp" : "png";
  const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  return `clipboard-image-${stamp}.${extension}`;
}

export function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("حدث خطأ أثناء لصق الصورة"));
    reader.readAsDataURL(file);
  });
}

export async function readClipboardImageFile() {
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

export function printDocument(title: string, body: string, session?: Session | null, orientation: "portrait" | "landscape" = "portrait") {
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

export function printableTable(headers: string[], rows: Array<Array<unknown>>) {
  if (!rows.length) return `<p>لا توجد بيانات للطباعة</p>`;
  return `<table><thead><tr>${headers.map((head) => `<th>${escapeHtml(head)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${printableCell(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}

export function printableRecord(fields: Array<[string, unknown]>) {
  return `<div class="grid">${fields.map(([label, value]) => `<div class="box"><strong>${escapeHtml(label)}</strong><span class="record-value">${printableCell(value)}</span></div>`).join("")}</div>`;
}

/**
 * The app's canonical base URL. Prefer the configured production URL so a QR code
 * generated on localhost or a preview build still points at production; fall back
 * to the current origin when it is not configured.
 */
export function appBaseUrl() {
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
export function orderQrUrl(order: Order) {
  const id = order.id || "";
  return /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(id)
    ? `${appBaseUrl()}/api/orders/${encodeURIComponent(id)}/qr`
    : "";
}

/** Render an order's QR link to a scannable PNG data URL for download/printing. */
export async function orderQrPng(order: Order, size = 512): Promise<string> {
  const url = orderQrUrl(order);
  if (!url) return "";
  return QRCode.toDataURL(url, { width: size, margin: 2, errorCorrectionLevel: "M" });
}

export const emptyOrder: Order = {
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

// Calendar dates (delivery date) are plain YYYY-MM-DD strings. Older API responses
// and cached rows may carry a full ISO timestamp; keep only the date part.
export function dateOnly(value: unknown): string {
  const match = normalizeDigitsToEnglish(value).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : "";
}

export function calculate(order: Order): Order {
  const workStage = normalizeWorkStage(order.workStage ?? order.workflow_stage ?? order.order_status);
  const materialsStatus = normalizeMaterialsStatus(order.materialsStatus);
  const items = (order.items || []).map((item) => ({ ...item, total: Number(item.quantity || 0) * Number(item.price || 0) }));
  const lineTotal = items.reduce((sum, item) => sum + item.total, 0);
  const total = lineTotal || Number(order.price || 0) * Number(order.quantity || 0);
  const remaining = total - Number(order.paid || 0);
  return { ...order, materialsStatus, workStage, workflow_stage: stageLabel(workStage) as WorkflowStage, items, total, remaining, net_balance: remaining + Number(order.old_balance || 0) };
}

export function normalizeProduct(product: Product): Product {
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

export const authRejectedEvent = "zunion-auth-rejected";

export async function backendJson<T>(path: string, options: RequestInit = {}): Promise<T> {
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

export function orderStatusFromApi(status: unknown, workStage: unknown): OrderStatus {
  const raw = String(status ?? "").trim();
  if (raw === "DELIVERED" || raw === "CUSTOMER_MESSAGED") return "تم التسليم";
  if (raw === "READY") return "جاهز";
  if (raw === "FINISH_STARTED" || raw === "FINISH_DONE" || normalizeWorkStage(workStage) === "finishing") return "في التشطيب";
  if (raw === "SENT_TO_WORKER" || raw === "WORKER_STARTED" || raw === "WORKER_DONE" || normalizeWorkStage(workStage) === "operation") return "في التشغيل";
  return stageToStatus(normalizeWorkStage(workStage));
}

export function apiStatusFromOrder(order: Order) {
  if (order.workStage === "cancelled") return "CANCELLED";
  if (order.order_status === "تم التسليم") return "DELIVERED";
  if (order.order_status === "جاهز" || order.workStage === "completed") return "READY";
  if (order.workStage === "finishing" && order.finishing_status !== "تم" && order.operation_status === "تم") return "WORKER_DONE";
  if (order.workStage === "finishing") return order.finishing_status === "تم" ? "FINISH_DONE" : "SENT_TO_FINISH";
  if (order.workStage === "operation") return order.operation_status === "تم" ? "WORKER_DONE" : "SENT_TO_WORKER";
  return "NEW";
}

export function orderFromApi(row: Record<string, unknown>): Order {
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

export const useServerAuth = import.meta.env.VITE_USE_SERVER_AUTH === "true";

export const isLocalHost = ["localhost", "127.0.0.1"].includes(window.location.hostname);

export function cardIconFor(title: string): LucideIcon {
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

export function StatCard({ title, value, tone = "", icon: Icon }: { title: string; value: ReactNode; tone?: string; icon?: LucideIcon }) {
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

export function LoadingPanel() {
  return <section className="panel"><p className="muted">جار تحميل البيانات...</p></section>;
}

export function ErrorPanel({ message }: { message: string }) {
  return <section className="panel"><p className="notice">{message}</p></section>;
}

export function EmptyRow({ colSpan }: { colSpan: number }) {
  return <tr><td colSpan={colSpan} className="empty-cell">لا توجد بيانات</td></tr>;
}

export type OrdersListRecord = Partial<Record<keyof Order | keyof DbOrder | "added_by" | "creator_name_snapshot" | "creator_name" | "username" | "user_email" | "product_name_snapshot" | "message_text", unknown>>;

export function valueText(value: unknown, fallback = "—") {
  const text = normalizeDigitsToEnglish(value).trim();
  return text || fallback;
}

export function orderDisplayType(order: OrdersListRecord) {
  return valueText(order.productName || order.product_name_snapshot || order.order_type || order.service_type);
}

export function normalizedOperationStatus(value: unknown) {
  const text = String(value ?? "").trim();
  if (["تم", "تم التشغيل", "مكتمل", "completed", "done", "WORKER_DONE"].includes(text)) return "تم";
  if (["جاري التشغيل", "قيد التشغيل", "بدأ التشغيل", "في التشغيل", "operation", "WORKER_STARTED", "SENT_TO_WORKER"].includes(text)) return "جاري التشغيل";
  return "لم يبدأ";
}

export function normalizedFinishingStatus(value: unknown) {
  const text = String(value ?? "").trim();
  if (["تم", "تم التشطيب", "مكتمل", "completed", "done", "FINISH_DONE"].includes(text)) return "تم";
  if (["جاري التشطيب", "قيد التشطيب", "بدأ التشطيب", "في التشطيب", "finishing", "FINISH_STARTED", "SENT_TO_FINISH"].includes(text)) return "جاري التشطيب";
  return "لم يبدأ";
}

export function listBadgeClass(value: string) {
  if (value === "تم" || value === "جاهز") return "badge badge-green";
  if (value === "جاري التشغيل" || value === "جاري التشطيب") return "badge badge-amber";
  if (value === "غير جاهز") return "badge badge-red";
  return "badge badge-gray";
}

export type SearchableUser = { id: string; username: string; fullName: string; email: string; role: string; status: "active" | "inactive"; lastLoginAt?: string };

export type SearchApiResponse = {
  orders: Record<string, unknown>[];
  ordersTotal: number;
  customers: Record<string, unknown>[];
  customersTotal: number;
  products: Record<string, unknown>[];
  productsTotal: number;
  users: Record<string, unknown>[];
  usersTotal: number;
};

export function Field({ label, value, onChange, type = "text", className, disabled }: { label: string; value: string | number; onChange: (value: string) => void; type?: string; className?: string; disabled?: boolean }) {
  const normalizedValue = normalizeDigitsToEnglish(value);
  const inputClassName = type === "date" ? `date-input ${normalizedValue ? "has-value" : "empty"}` : undefined;
  return <label className={className}>{label}<input className={inputClassName} type={type} value={normalizedValue} onChange={(event) => onChange(normalizeDigitsToEnglish(event.target.value))} disabled={disabled} /></label>;
}

export function ErrorText({ message }: { message?: string }) {
  return message ? <small className="field-error">{message}</small> : null;
}

export function ReadonlyText({ label, value, className }: { label: string; value: string; className?: string }) {
  return <label className={className}>{label}<input value={normalizeDigitsToEnglish(value)} readOnly /></label>;
}

export type ImageInputWithClipboardProps = {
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

export function formatFileSize(size?: number) {
  if (!size) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function AttachmentImage({ src, alt, className, onOpen }: { src: string; alt: string; className?: string; onOpen?: () => void }) {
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
          <img src={src} alt={alt} onClick={(event) => event.stopPropagation()} />
        </div>
      )}
    </>
  );
}

export function ImageInputWithClipboard({ label, value, fileName, fileSize, source, active, status, large, required, pasteOnly, pasteLabel, error, disabled, onActivate, onPaste, onRemove, onDropFile, onView }: ImageInputWithClipboardProps) {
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

export function formatDisplayDate(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return raw;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export const knownViews: View[] = ["dashboard", "orders", "new", "editOrder", "drafts", "draftEdit", "addCustomer", "addProduct", "products", "search", "worker", "machineDist", "finish", "print", "sewing", "archive", "customers", "customerAccounts", "customerLedger", "finance", "reports", "audit", "import", "attendance", "alerts", "purchases", "stock", "settings", "menu"];
