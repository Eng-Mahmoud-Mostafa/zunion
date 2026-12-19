import { decimalSum, financeRange, financialRows, readFinancialPeriod, invalidateFinancialReads, summarizeRows, availableYears } from "./financeRead.js";
import { lockFinancialPosting, assertFinancialDateOpen, openFinancialPeriod, transferFinancialPeriod } from './financialPeriods.js';
import { authorizeSession, permissionsForProfile } from "./authorization.js";
import { EMBROIDERY_TYPES, SEWING_TYPES, isPrintingType, isSewingType, sqlTypeList } from "./orderTypes.js";
import { maintenanceStatus, requireMaintenance, unlockMaintenance } from "./financeMaintenance.js";
import { CREATOR_NAME_SQL, CREATOR_NAME_JOIN, resolveOrderCreators, resolveArchivedCreators } from "./creatorNames.js";
import { checkSessionRevocation, revokeSession, sessionIdentity } from "./sessionRevocation.js";
import { WORKER_DEPARTMENTS, WORKER_DEPARTMENT_LABELS } from "./workerProfile.js";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import multer from "multer";
import { z } from "zod";
import { config, type UserRole } from "./config.js";
import { query, tx } from "./db.js";
import { appSessionLive, audit, hashSecret, nextTokenVersion, otpCode, randomToken, requireAuth, requireRole, signAppSession, verifyAppSession, type AppSession } from "./security.js";
import { sendVerificationEmail } from "./email.js";
import { attendanceEmployeeCreateSchema, attendanceImportSchema, attendancePaySchema, customerSchema, customerTransactionSchema, customerTransactionUpdateSchema, finishingSchema, machineAssignmentSchema, machineCreateSchema, machineMoveSchema, machineReorderSchema, machineSchema, machineUpdateSchema, orderSchema, partyCreateSchema, partyUpdateSchema, printingSchema, problemSchema, productSchema, sewingSchema, staffSchema, statusSchema, workerCreateSchema, workerSchema, workerUpdateSchema } from "./validation.js";
import { analyzeImport, applyImport, computePay, normalizeName, type ExistingEmployee, type PayMethod } from "./attendance.js";
import { ensureCustomer, loadOrder, nextOrderNumber } from "./orders.js";
import { ORDER_EDIT_SUMMARY_JOIN, ORDER_EDIT_SUMMARY_SELECT, diffOrder, loadOrderHistory, queryWithEditSummary, recordOrderEdit } from "./orderEdits.js";
import { machineDistributionSnapshot, appendMachineAssignment, loadMachineAssignment, moveMachineAssignment, reorderMachineAssignments, removeMachineAssignment } from "./machineAssignments.js";
import { createMachineConfiguration, updateMachineConfiguration, findMachineByName, listMachines, loadMachine, removeMachine } from "./machines.js";
import { createTransaction, deleteTransaction, ensureCustomerAccount, listTransactions, updateTransaction } from "./customerAccounts.js";
import { getBalances, getLedger, getCustomerPaymentReceipts, openNewPeriod, recordPayment } from "./accountLedger.js";
import { getPaymentMethods, savePaymentMethods } from "./paymentMethods.js";
import { isAccountDate } from "./accountDates.js";
import { isReservedRoleName, roleUpdateRejection, validatePermissions, type PermissionKey } from "./permissions.js";
import { SEED_USERS, SEED_PASSWORD } from "./seeds.js";
import { ensureSeededUsers } from "./seed.js";
import { ensureSchema } from "./ensureSchema.js";
import { orderScope } from "./orderScope.js";
import { lowStockThreshold, saveLowStockThreshold } from "./extras.js";
import { financeChanged, privateNotice, notificationsFor, orderChanged, readAllNotifications, readNotification, staffChanged } from "./notifications.js";
import { findTrackedOrders, searchTerm, trackingPage } from "./tracking.js";
import { STOCK_REQUEST_SELECT, stockAdjustSchema, stockRejectSchema, stockRequestSchema } from "./stock.js";
import { PURCHASE_COLUMNS, WALLET_SUMMARY_SQL, purchaseExpenseSchema, purchaseTopupSchema, purchaseCreateSchema, purchaseFulfillSchema, purchaseReceiveSchema, purchaseRejectSchema } from "./purchases.js";
import { whatsappNumber } from "./whatsapp.js";
import { readProductionQueue, saveProductionQueue, completeProductionOrder, AWAITING_FINISHING_SQL } from "./productionCompletion.js";

const app = express();
let ready: Promise<void> = Promise.resolve();
// Export immediately for Vercel; requests wait for the same initialization.
app.use(async (_req, _res, next) => {
  try { await ready; next(); } catch (error) { next(error); }
});
fs.mkdirSync(config.uploadDir, { recursive: true });

app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({ origin: config.appOrigin, credentials: true }));
// Attendance imports can carry thousands of punch rows; give them a larger body
// limit. Registered before the global parser so express.json skips the already-
// parsed body for these paths and every other route keeps the tighter 1mb cap.
app.use("/api/attendance", express.json({ limit: "25mb" }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(checkSessionRevocation);

const serviceRoutedPrefixes = [
  "/auth",
  "/orders",
  "/production",
  "/machine-assignments",
  "/machines",
  "/workers",
  "/settings",
  "/account-ledger",
  "/account-balances",
  "/customers",
  "/customer-accounts",
  "/products",
  "/parties",
  "/search",
  "/monthly-periods",
  "/expenses",
  "/incomes",
  "/reports",
  "/dashboard",
  "/notifications",
  "/audit",
  "/finance",
  "/users",
  "/roles",
  "/finishing",
  "/track",
  "/purchases",
  "/stock",
  "/payment-methods",
];

app.use((req, _res, next) => {
  if (req.path === "/health" || serviceRoutedPrefixes.some((prefix) => req.path === prefix || req.path.startsWith(`${prefix}/`))) {
    req.url = `/api${req.url}`;
  }
  next();
});

app.use(authorizeSession);

// أي دور صلاحياته مشتريات/مخزن فقط (بأي اسم، حتى لو دور مخصص) يرى هذين القسمين فقط: لا أوردرات ولا عملاء ولا حسابات.
// يعتمد على الصلاحيات لا على اسم الدور. أي دور عنده صلاحية تشغيل/أوردرات/عملاء/مالية لا يتأثر.
const DATA_PERMISSIONS = ["orders.view", "orders.open", "orders.openFinishing", "orders.create", "operation.view", "finishing.view", "customers.view", "dailyAccounts.view", "salaries.view", "reports.view", "users.view", "roles.view", "audit.view"];
app.use((req, res, next) => {
  const session = req.authorizedSession;
  const perms = Array.isArray(session?.permissions) ? (session!.permissions as string[]) : [];
  const purchases = perms.some((key) => key.startsWith("purchases."));
  const stock = perms.some((key) => key.startsWith("stock."));
  if (!session || (!purchases && !stock) || DATA_PERMISSIONS.some((key) => perms.includes(key))) return next();
  const under = (prefix: string) => req.path === prefix || req.path.startsWith(`${prefix}/`);
  if ((purchases && (under("/api/purchases") || (req.method === "POST" && req.path === "/api/uploads") || (req.method === "GET" && under("/api/photos")))) || (stock && under("/api/stock")) || req.path === "/api/health" || under("/api/auth")) return next();
  if (stock && req.method === "GET" && req.path === "/api/products") return next();
  return res.status(403).json({ message: "غير مصرح لك بتنفيذ هذا الإجراء" });
});

app.get("/api/finance/maintenance", requireAppPermission("dailyAccounts.view"), async (req,res) => {
  res.set("Cache-Control", "no-store");
  try { res.json({...await maintenanceStatus(req),permissions:req.authorizedSession?.permissions??[]}); } catch { res.status(503).json({message:"تعذر التحقق من قفل الصيانة"}); }
});
app.post("/api/finance/maintenance/unlock", requireAppPermission("dailyAccounts.view"), unlockMaintenance);
app.use(["/api/finance", "/api/monthly-periods", "/api/expenses", "/api/incomes", "/api/reports"], requireAppPermission("dailyAccounts.view"), requireMaintenance);

// Customer accounts need the module permission only. The maintenance password
// guards the expenses and revenues area alone (the owner's choice).
app.use(["/api/account-ledger", "/api/account-balances", "/api/customer-accounts"], requireAppPermission("customers.view"));
app.get("/api/health", async (_req, res) => {
  let dbStatus: string;
  let productionSchema = "unavailable";
  let machineSlots = false;
  let workerProfiles = false;
  let sessionRevocations = false;
  let creatorNames = false;
  if (!config.databaseConfigured) {
    dbStatus = "not_configured";
  } else {
    try {
      const schema = await query("select to_regclass('public.production_queues') is not null and to_regclass('public.production_stage_completions') is not null as ready, exists(select 1 from information_schema.columns where table_schema='public' and table_name='machine_assignments' and column_name='queue_position') as machine_slots, exists(select 1 from information_schema.columns where table_schema='public' and table_name='workers' and column_name='payment_method') as worker_profiles, to_regclass('public.revoked_app_sessions') is not null as session_revocations, to_regclass('public.order_creator_names') is not null and (select count(*)=2 from pg_trigger where tgname in ('orders_capture_creator_name','users_capture_order_creator_names') and not tgisinternal) as creator_names");
      productionSchema = schema.rows[0]?.ready ? "ready" : "pending";
      machineSlots = schema.rows[0]?.machine_slots === true;
      workerProfiles = schema.rows[0]?.worker_profiles === true;
      sessionRevocations = schema.rows[0]?.session_revocations === true;
      creatorNames = schema.rows[0]?.creator_names === true;
      dbStatus = "ok";
    } catch (error) {
      dbStatus = error instanceof Error ? error.message : "error";
    }
  }
  res.status(200).json({
    ok: true,
    db: dbStatus,
    productionSchema,
    machineSlots,
    workerProfiles,
    sessionRevocations,
    creatorNames,
    email: config.resend.apiKey ? "configured" : "not_configured",
    time: new Date().toISOString(),
  });
});

const passwordCodeRate = new Map<string, number[]>();
const resetAttemptRate = new Map<string, number[]>();

/**
 * Bulk password reset. The password lives only here and is never returned to a
 * client; the confirmation phrase is deliberately password-free so the secret
 * cannot leak through prompts, UI copy, logs, or network payloads.
 */
const BULK_RESET_PASSWORD = process.env.BULK_RESET_PASSWORD || "1234";
const BULK_RESET_CONFIRMATION = "RESET";
const upload = multer({
  dest: config.uploadDir,
  limits: { fileSize: 10 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    cb(null, allowed.includes(file.mimetype));
  },
});

function sanitizeFileName(name: string) {
  return name.replace(/[^\w.\-]+/g, "-").slice(0, 120);
}

function param(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value ?? "";
}

function workStageFromStatus(status: string) {
  if (status === "NEW") return "new";
  if (["SENT_TO_WORKER", "WORKER_STARTED"].includes(status)) return "operation";
  if (["WORKER_DONE", "SENT_TO_FINISH", "FINISH_STARTED", "FINISH_DONE"].includes(status)) return "finishing";
  if (["READY", "CUSTOMER_MESSAGED", "DELIVERED"].includes(status)) return "completed";
  if (status === "CANCELLED") return "cancelled";
  return "new";
}

function financialAllowed(req:express.Request){return appSessionHasPermission(loadAppSessionCookie(req),'dailyAccounts.view');}
function stripFinancial<T extends Record<string, unknown>>(row: T, req:express.Request): T {
  if (financialAllowed(req)) return row;
  const clone = { ...row };
  for (const key of ["price", "total", "paid", "remaining", "old_account", "net_account", "total_unpaid_balance"]) delete clone[key];
  return clone as T;
}

function safeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseJsonArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function qrDate(value: unknown) {
  const raw = String(value ?? "").trim();
  if (!raw) return "—";
  const date = new Date(raw);
  if (!Number.isNaN(date.getTime())) return date.toLocaleDateString("ar-EG");
  return safeHtml(raw);
}

function qrMaterials(value: unknown) {
  const raw = String(value ?? "").trim();
  if (raw === "available" || raw === "موجود") return "موجود";
  if (raw === "unavailable" || raw === "غير موجود") return "غير موجود";
  return safeHtml(raw) || "—";
}

function orderQrPage(row: Record<string, unknown>) {
  const operations = parseJsonArray(row.operation_methods).map((m) => String(m)).filter(Boolean);
  const attachments = parseJsonArray(row.operation_attachments) as { method?: unknown; workOrder?: unknown; logo?: unknown }[];
  const methodRows = operations.map((method) => {
    const att = attachments.find((item) => item && item.method === method);
    return {
      method,
      workOrder: att?.workOrder === true,
      logo: att?.logo === true,
    };
  });
  const legacyWork = Boolean(String(row.work_order_image_url ?? "").trim());
  const legacyLogo = Boolean(String(row.logo_image_url ?? "").trim());
  const hasWork = methodRows.some((item) => item.workOrder) || legacyWork;
  const hasLogo = methodRows.some((item) => item.logo) || legacyLogo;
  const detailsText = String(row.details ?? "").trim();
  const notesText = String(row.notes ?? "").trim();
  const qualityText = String(row.quality_notes ?? "").trim();

  const infoRows = [
    { label: "رقم الأوردر", value: safeHtml(row.order_number) },
    { label: "تاريخ الأوردر", value: qrDate(row.created_at) },
    { label: "تاريخ التسليم", value: qrDate(row.delivery_date) },
    { label: "اسم العميل", value: safeHtml(row.customer_name_snapshot) },
    { label: "كود العميل", value: safeHtml(row.customer_code_snapshot) },
    { label: "على", value: safeHtml(row.source_party) },
    { label: "نوع المنتج", value: safeHtml(row.product_name_snapshot ?? row.type) },
    { label: "اللون", value: safeHtml(row.color) },
    { label: "العدد", value: safeHtml(row.quantity) },
    { label: "الخامات", value: qrMaterials(row.materials_status) },
  ];

  const sections = `
    <section class="sec">
      <ol class="info-list">${infoRows.map((item) => `<li><span class="k">${item.label}</span><span class="v">${item.value || "—"}</span></li>`).join("")}</ol>
    </section>
    <section class="sec">
      <h3>طريقة التشغيل</h3>
      ${methodRows.length ? `<ol class="ops">${methodRows.map((item) => `<li>${safeHtml(item.method)}</li>`).join("")}</ol>` : "<p class=\"muted\">—</p>"}
    </section>
    <section class="sec">
      <h3>أمر الشغل</h3>
      <p class="muted">${hasWork ? "مرفق" : "غير مرفق"}</p>
    </section>
    <section class="sec">
      <h3>أمر اللوح</h3>
      <p class="muted">${hasLogo ? "مرفق" : "غير مرفق"}</p>
    </section>
    ${detailsText ? `<section class="sec"><h3>التفاصيل</h3><div class="box">${safeHtml(detailsText)}</div></section>` : ""}
    ${notesText ? `<section class="sec"><h3>ملاحظات</h3><div class="box">${safeHtml(notesText)}</div></section>` : ""}
    ${qualityText ? `<section class="sec"><h3>ملاحظات الجودة</h3><div class="box">${safeHtml(qualityText)}</div></section>` : ""}`;

  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${safeHtml(`بيانات الأوردر ${row.order_number ?? ""}`)}</title>
    <style>
      *{box-sizing:border-box}
      body{font-family:Tahoma,Arial,sans-serif;color:#111827;background:#f3f6fa;margin:0;padding:16px;direction:rtl}
      .card{max-width:640px;margin:0 auto;background:#fff;border:1px solid #e5e7eb;border-radius:14px;padding:18px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
      h1.title{font-size:22px;font-weight:900;margin:0 0 2px;text-align:center;color:#111827}
      p.tip{font-size:12px;color:#6b7280;text-align:center;margin:0 0 16px}
      .sec{margin-bottom:16px}
      .sec h3{font-size:14px;font-weight:900;color:#111827;margin:0 0 8px;padding-bottom:5px;border-bottom:2px solid #e5e7eb}
      .info-list{list-style:none;margin:0;padding:0}
      .info-list li{display:flex;justify-content:space-between;gap:12px;padding:8px 10px;border:1px solid #e5e7eb;border-radius:8px;margin-bottom:6px;background:#fafbfc;font-size:14px}
      .info-list .k{color:#6b7280;font-weight:700;white-space:nowrap}
      .info-list .v{font-weight:800;text-align:left;overflow-wrap:anywhere}
      .ops{margin:0;padding-inline-start:20px;font-size:14px;line-height:2}
      .box{border:1px solid #e5e7eb;border-radius:8px;padding:10px 12px;font-size:13px;line-height:1.9;white-space:pre-wrap;background:#fafbfc}
      .muted{font-size:14px;color:#374151;margin:0}
      .open-sys{display:block;text-align:center;margin:0 0 16px;background:#ED1525;color:#fff;text-decoration:none;font-weight:800;font-size:15px;padding:12px 16px;border-radius:10px}
      .open-sys:active{background:#c40f1d}
      .footer{margin-top:18px;text-align:center;font-size:11px;color:#9ca3af}
    </style></head><body>
    <div class="card">
      <h1 class="title">أوردر رقم ${safeHtml(row.order_number) || "—"}</h1>
      <p class="tip">بيانات الأوردر للاطلاع فقط</p>
      <a class="open-sys" href="/#editOrder/${safeHtml(row.id)}">فتح في النظام</a>
      ${sections}
      <div class="footer">Zunion</div>
    </div>
    </body></html>`;
}

type AppUser = {
  id?: string;
  username: string;
  full_name: string;
  email: string;
  role: string;
  password_hash?: string;
  password_salt?: string;
  is_active?: boolean;
  must_change_password?: boolean;
  token_version?: number;
  permission_overrides?: { allow?: string[]; deny?: string[] };
  source?: "supabase" | "local" | "seeded";
};

function seededPasswordSalt(username: string) {
  return crypto.createHash("sha256").update(`zunion-seeded-salt:${username}`).digest("hex").slice(0, 16);
}

const seededUsers: Record<string, AppUser> = Object.fromEntries(
  SEED_USERS.map((user) => {
    const password_salt = seededPasswordSalt(user.username);
    return [user.username, { ...user, password_salt, password_hash: hashSecret(`${password_salt}:${SEED_PASSWORD}`), source: "seeded" as const }];
  }),
);

function passwordHash(password: string, salt: string) {
  return hashSecret(`${salt}:${password}`);
}

function passwordValid(profile: AppUser, password: string) {
  return Boolean(profile.password_hash && profile.password_salt && profile.password_hash === passwordHash(password, profile.password_salt));
}

function rateLimited(key: string, map: Map<string, number[]>, limit: number, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const events = (map.get(key) ?? []).filter((time) => now - time < windowMs);
  if (events.length >= limit) return true;
  map.set(key, [...events, now]);
  return false;
}

async function supabaseRest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!config.supabaseUrl || !config.supabaseServiceKey) {
    throw new Error("Supabase server env vars are missing.");
  }
  const response = await fetch(`${config.supabaseUrl}/rest/v1/${path}`, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(20000),
    headers: {
      apikey: config.supabaseServiceKey,
      Authorization: `Bearer ${config.supabaseServiceKey}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...init.headers,
    },
  });
  if (!response.ok) {
    const details = await response.text();
    throw new Error(details || response.statusText);
  }
  return response.status === 204 ? ([] as T) : response.json() as Promise<T>;
}

// Existing backend credentials remain authoritative for accounts that have them.
// This is a deterministic store selection, never a retry after a wrong password.
async function existingCredentialProfile(identifier:string){
 const {rows}=await query<AppUser>(`select id,username,full_name,email,role::text as role,password_hash,password_salt,is_active,must_change_password,token_version,permission_overrides
 from users where (lower(username)=lower($1) or lower(email)=lower($1) or lower(email)=lower($1||'@zunion.local'))
 and password_hash is not null and password_salt is not null limit 1`,[identifier]);
 return rows[0]?{...rows[0],source:'local' as const}:null;
}
async function loadProfile(username: string) {
  const existing=await existingCredentialProfile(username);
  if(existing)return existing;
  if (config.supabaseUrl && config.supabaseServiceKey) {
    try {
      const rows = await supabaseRest<AppUser[]>(`users_profile?username=eq.${encodeURIComponent(username)}&select=*`);
      if (rows[0]) return { ...rows[0], source: "supabase" as const };
      return null;
    } catch (error) {
      throw new Error("Authorization authority unavailable");
    }
  }
  let shadowTokenVersion: number | undefined;
  try {
    const { rows } = await query<AppUser>(
      `select id, username, full_name, email, role::text as role, password_hash, password_salt, is_active, must_change_password, token_version, permission_overrides
       from users
       where lower(username) = lower($1) or lower(email) = lower($2)
       limit 1`,
      [username, `${username}@zunion.local`],
    );
    if (rows[0]?.password_hash) return { ...rows[0], source: "local" as const };
    shadowTokenVersion = rows[0]?.token_version ?? undefined;
  } catch (error) {
    console.warn("Local users profile lookup failed; using seeded fallback.", error instanceof Error ? error.message : error);
  }
  const seeded = seededUsers[username];
  return seeded ? { ...seeded, token_version: shadowTokenVersion ?? 0, source: "seeded" as const } : null;
}

async function findProfileByEmail(identifier: string) {
  const value = identifier.trim().toLowerCase();
  const existing=await existingCredentialProfile(value);
  if(existing)return existing;
  if (config.supabaseUrl && config.supabaseServiceKey) {
    try {
      const rows = await supabaseRest<AppUser[]>(
        `users_profile?or=(email.eq.${encodeURIComponent(value)},username.eq.${encodeURIComponent(value)})&select=*&limit=1`,
      );
      if (rows[0]) return { ...rows[0], source: "supabase" as const };
      return null;
    } catch (error) {
      throw new Error("Authorization authority unavailable");
    }
  }
  let shadowTokenVersion: number | undefined;
  try {
    const { rows } = await query<AppUser>(
      `select id, username, full_name, email, role::text as role, password_hash, password_salt, is_active, must_change_password, token_version, permission_overrides
       from users
       where lower(email) = lower($1) or lower(username) = lower($1) or lower(username || '@zunion.local') = lower($1)
       limit 1`,
      [value],
    );
    if (rows[0]?.password_hash) return { ...rows[0], source: "local" as const };
    shadowTokenVersion = rows[0]?.token_version ?? undefined;
  } catch (error) {
    console.warn("Local profile email lookup failed.", error instanceof Error ? error.message : error);
  }
  const seedMatch = Object.entries(seededUsers).find(([username, user]) => username.toLowerCase() === value || user.email.toLowerCase() === value);
  return seedMatch ? { ...seedMatch[1], token_version: shadowTokenVersion ?? 0, source: "seeded" as const } : null;
}

async function loadProfileById(id: string) {
  if (config.supabaseUrl && config.supabaseServiceKey) {
    try {
      const rows = await supabaseRest<AppUser[]>(`users_profile?id=eq.${encodeURIComponent(id)}&select=*&limit=1`);
      if (rows[0]) return { ...rows[0], source: "supabase" as const };
      return null;
    } catch (error) {
      throw new Error("Authorization authority unavailable");
    }
  }
  try {
    const { rows } = await query<AppUser>(
      `select id, username, full_name, email, role::text as role, password_hash, password_salt, is_active, must_change_password, token_version, permission_overrides
       from users
       where id = $1
       limit 1`,
      [id],
    );
    if (rows[0]) return { ...rows[0], source: "local" as const };
  } catch (error) {
    console.warn("Local users id lookup failed.", error instanceof Error ? error.message : error);
  }
  return null;
}

/**
 * Counts active Master accounts. Fails closed: if neither data source can be
 * read we cannot prove a Master would remain, so the caller must abort rather
 * than assume the operation is safe.
 */
async function countActiveMasters(excludeId?: string): Promise<number> {
  if (config.supabaseUrl && config.supabaseServiceKey) {
    try {
      const rows = await supabaseRest<AppUser[]>("users_profile?is_active=eq.true&role=eq.Master&select=id");
      return rows.filter((row) => (excludeId ? row.id !== excludeId : true)).length;
    } catch (error) {
      throw new Error("Authorization authority unavailable");
    }
  }
  try {
    const { rows } = await query<{ n: number }>(`select count(*)::int as n from users where is_active = true and role::text = 'Master'`);
    const total = rows[0]?.n ?? 0;
    if (!excludeId) return total;
    const target = await query<AppUser>(`select role::text as role, is_active from users where id = $1 limit 1`, [excludeId]);
    const row = target.rows[0];
    if (row && row.role === "Master" && row.is_active !== false) return Math.max(total - 1, 0);
    return total;
  } catch (error) {
    console.warn("Local users Master count failed.", error instanceof Error ? error.message : error);
  }
  throw guardedError("تعذر التحقق من حسابات Master المتبقية، تم إيقاف العملية مؤقتًا", 503);
}

function guardedError(message: string, status = 409) {
  return Object.assign(new Error(message), { status });
}

type RoleRow = { id: string; name: string; status?: string | null; permissions?: string[] | null; is_system_role?: boolean | null };

/** Reads from the role editor authority, without outage-driven fallback. */
async function loadRoleById(id: string): Promise<RoleRow | null> {
  if (config.supabaseUrl && config.supabaseServiceKey) {
    try {
      const rows = await supabaseRest<RoleRow[]>(`roles?id=eq.${encodeURIComponent(id)}&select=id,name,status,permissions,is_system_role&limit=1`);
      if (rows[0]) return rows[0];
      return null;
    } catch { throw new Error("Authorization authority unavailable"); }
  }
  try {
    const { rows } = await query<RoleRow>(`select id, name, status, permissions, is_system_role from roles where id = $1 limit 1`, [id]);
    return rows[0] ?? null;
  } catch (error) {
    console.warn("Local role read failed.", error instanceof Error ? error.message : error);
  }
  return null;
}

async function assertMasterNotOrphaned(targetId: string, nextRole?: string, nextActive?: boolean) {
  const profile = await loadProfileById(targetId);
  if (!profile) throw guardedError("تعذر العثور على حساب المستخدم", 404);
  const isActiveMaster = profile.role === "Master" && profile.is_active !== false;
  if (!isActiveMaster) return profile;
  const dropsMaster = (nextRole !== undefined && nextRole !== "Master") || nextActive === false;
  if (!dropsMaster) return profile;
  const remaining = await countActiveMasters(targetId);
  if (remaining <= 0) throw guardedError("لا يمكن تعطيل آخر حساب Master فعال في النظام");
  return profile;
}

function sendRouteError(res: any, error: unknown, fallbackMessage: string) {
  const status = typeof (error as { status?: unknown })?.status === "number" ? (error as { status: number }).status : 500;
  const message = error instanceof Error && error.message ? error.message : fallbackMessage;
  const payload: Record<string, unknown> = { message };
  if (status >= 500) payload.details = error instanceof Error ? error.message : String(error);
  return res.status(status).json(payload);
}

async function persistProfilePassword(profile: AppUser, password: string, mustChangePassword: boolean, tokenVersion = nextTokenVersion(profile.token_version)) {
  const salt = randomToken(12);
  const password_hash = passwordHash(password, salt);
  const username = (profile.username || "").trim().toLowerCase();
  const email = profile.email || `${username}@zunion.local`;

  if (profile.source === "supabase" && profile.id && config.supabaseUrl && config.supabaseServiceKey) {
    try {
      await supabaseRest(`users_profile?id=eq.${encodeURIComponent(profile.id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          password_salt: salt,
          password_hash,
          must_change_password: mustChangePassword,
          token_version: tokenVersion,
        }),
      });
    } catch (error) {
      console.error("Supabase users_profile password update error", {
        message: error instanceof Error ? error.message : String(error),
        profileId: profile.id,
      });
      throw new Error("تعذر تغيير كلمة المرور حالياً. حاول مرة أخرى");
    }
  }

  try {
    const { rows } = await query<AppUser>(
      `insert into users (email, role, username, full_name, password_salt, password_hash, must_change_password, token_version)
       values ($1,$2,$3,$4,$5,$6,$7,$8)
       on conflict (email) do update set
         role = excluded.role,
         username = coalesce(nullif(excluded.username, ''), users.username),
         full_name = coalesce(excluded.full_name, users.full_name),
         password_salt = excluded.password_salt,
         password_hash = excluded.password_hash,
         must_change_password = excluded.must_change_password,
         token_version = excluded.token_version,
         is_active = true
       returning id, username, full_name, email, role::text as role, password_hash, password_salt, is_active, must_change_password, token_version, permission_overrides`,
      [email, profile.role, username, profile.full_name, salt, password_hash, mustChangePassword, tokenVersion],
    );
    return { ...rows[0], source: profile.source === "supabase" ? ("supabase" as const) : ("local" as const) };
  } catch (error) {
    if (profile.source === "supabase") {
      console.warn("Local users password sync failed; users_profile was updated.", error);
      return { ...profile, password_hash, password_salt: salt, must_change_password: mustChangePassword, token_version: tokenVersion, source: "supabase" as const };
    }
    console.error("Local users password update error", error);
    throw new Error("تعذر تغيير كلمة المرور حالياً. حاول مرة أخرى");
  }
}

async function makeSession(user: AppUser, stayLoggedIn = true) {
  const maxAge = stayLoggedIn ? 14 * 24 * 60 * 60 * 1000 : 8 * 60 * 60 * 1000;
  const permissions = await permissionsForProfile(user);
  return {
    session: {
      sessionId: String(crypto.randomUUID()),
      userId: user.id,
      authSource: user.source,
      email: user.email,
      username: user.username,
      fullName: user.full_name,
      role: user.role,
      mustChangePassword: user.must_change_password === true,
      tokenVersion: user.token_version ?? 0,
      permissions,
      loggedInAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + maxAge).toISOString(),
    },
    maxAge,
  };
}

function loadAppSessionCookie(req: express.Request): AppSession | null {
  if (req.sessionRevoked) return null;
  if (req.authorizedSession) return req.authorizedSession;
  const raw = req.cookies?.zunion_app_session;
  if (typeof raw !== "string") return null;
  const session = verifyAppSession(raw);
  return appSessionLive(session) ? session : null;
}

function setAppSessionCookie(res: express.Response, session: object, maxAge: number) {
  res.set("Cache-Control", "no-store");
  res.cookie("zunion_app_session", signAppSession(session as AppSession), {
    httpOnly: true,
    sameSite: "lax",
    secure: config.nodeEnv === "production",
    path: "/",
    maxAge,
  });
}

function requireFinanceSession(req: express.Request, res: express.Response, next: express.NextFunction) {
  const session = loadAppSessionCookie(req);
  if (!session) return res.status(401).json({ error: "يجب تسجيل الدخول أولا." });
  if (!appSessionHasPermission(session, "dailyAccounts.view")) {
    return res.status(403).json({ error: "ليس لديك صلاحية لحفظ المعاملات المالية." });
  }
  return next();
}

function appSessionHasPermission(session: AppSession | null, permission: PermissionKey) {
  if (!session) return false;
  return Array.isArray(session.permissions) && session.permissions.includes(permission);
}

async function canReadOrderRecord(req: express.Request, order: { id?: unknown; work_stage?: unknown; draft?: unknown }) {
  const session = loadAppSessionCookie(req);
  if (!session) return false;
  const stage = String(order.work_stage ?? "");
  if (session.role === "Worker") {
    if (!appSessionHasPermission(session, "operation.view") || order.draft) return false;
    if (stage === "operation") return true;
    const completed = await query("select 1 from production_stage_completions where order_id=$1 limit 1", [order.id]);
    return completed.rows.length > 0;
  }
  if (session.role === "Finish" || session.role === "Finishing") return stage === "finishing" && appSessionHasPermission(session, "finishing.view");
  return appSessionHasPermission(session, "orders.view")
    // «orders.open» / «orders.openFinishing»: read one order from the التشغيل / التشطيب screens, without the full orders list.
    || (stage === "operation" && appSessionHasPermission(session, "orders.open"))
    || (stage === "finishing" && appSessionHasPermission(session, "orders.openFinishing"))
    || (stage === "operation" && appSessionHasPermission(session, "operation.view"))
    || (stage === "finishing" && appSessionHasPermission(session, "finishing.view"));
}

async function tryNotify(action: () => Promise<unknown>) {
  try { await action(); }
  catch (error) { console.error("Notification delivery failed", error); }
}

// قسم المشتريات: كل إجراء له صلاحيته؛ لا يوجد أي ربط بالأوردرات أو العملاء أو الحسابات.
const purchaseSession = (req: express.Request) => req.authorizedSession ?? loadAppSessionCookie(req);
const purchaseBy = (req: express.Request) => String(purchaseSession(req)?.fullName || purchaseSession(req)?.username || req.user!.email);
const isUuid = (value: string) => z.string().uuid().safeParse(value).success;
// The requester, a Master, or whoever can change stock may confirm that the goods arrived.
const mayReceive = (req: express.Request, requestedById: unknown) =>
  req.user!.role === "Master" || String(requestedById) === req.user!.id || appSessionHasPermission(purchaseSession(req), "stock.adjust");
// Nobody approves their own request, except Master.
const ownRequest = (req: express.Request, requestedById: unknown) => req.user!.role !== "Master" && String(requestedById) === req.user!.id;
const purchaseView = (req: express.Request, row: Record<string, any>) => {
  const { requestedById, requestedByUsername, ...view } = row;
  return { ...view, mine: String(requestedById) === req.user!.id,
    canDecide: row.status === "pending" && appSessionHasPermission(purchaseSession(req), "purchases.approve") && !ownRequest(req, requestedById),
    canReceive: row.status === "done" && mayReceive(req, requestedById) };
};
async function purchaseConflict(res: express.Response, id: string, message: string) {
  const exists = await query("select 1 from purchase_requests where id=$1", [id]);
  return res.status(exists.rows[0] ? 409 : 404).json({ message: exists.rows[0] ? message : "الطلب غير موجود" });
}
async function tellRequester(row: Record<string, any>, status: string, title: string, body: string) {
  if (row.requestedByUsername) await privateNotice(row.requestedByUsername, `purchase:${row.id}:${status}`, "purchase", title, body, "purchases", row.id).catch(() => undefined);
}

app.get("/api/purchases", requireAuth, requireAppPermission("purchases.view"), async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { rows } = await query(`select ${PURCHASE_COLUMNS} from purchase_requests
    order by (status in ('pending','approved','done')) desc, requested_at desc limit 500`);
  const wallet = (await query(WALLET_SUMMARY_SQL)).rows[0];
  const expenses = (await query(`select id, details, quantity::float8 as quantity, unit_price::float8 as "unitPrice", amount::float8 as amount,
    by_name as "byName", created_at as "createdAt" from purchase_wallet_entries where kind='expense' order by created_at desc limit 100`)).rows;
  res.json({
    requests: rows.map((row) => purchaseView(req, row)),
    wallet: { given: wallet.given, spent: wallet.spent, remaining: Math.round((wallet.given - wallet.spent) * 100) / 100 },
    expenses,
    canTopup: appSessionHasPermission(purchaseSession(req), "purchases.approve"),
    canSpend: appSessionHasPermission(purchaseSession(req), "purchases.fulfill"),
  });
});

// محفظة المشتريات: إضافة عهدة (معاه) أو مصروف خارج الطلبات.
app.post("/api/purchases/wallet/topup", requireAuth, requireAppPermission("purchases.approve", "ليس لديك صلاحية إضافة مبلغ للمحفظة"), async (req, res) => {
  const parsed = purchaseTopupSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "اكتب المبلغ" });
  const { rows } = await query("insert into purchase_wallet_entries (kind, details, amount, by_name) values ('topup',$1,$2,$3) returning id",
    [parsed.data.details, parsed.data.amount, purchaseBy(req)]);
  await audit(req.user!, "PURCHASE_WALLET_TOPUP", "purchase_wallet_entries", rows[0].id, undefined, { amount: parsed.data.amount });
  res.status(201).json({ ok: true });
});

app.post("/api/purchases/wallet/expense", requireAuth, requireAppPermission("purchases.fulfill", "ليس لديك صلاحية إضافة مصروف"), async (req, res) => {
  const parsed = purchaseExpenseSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "اكتب التفاصيل والعدد والسعر" });
  const { rows } = await query(
    `insert into purchase_wallet_entries (kind, details, quantity, unit_price, amount, by_name)
     values ('expense',$1,$2::numeric,$3::numeric,round($2::numeric*$3::numeric,2),$4) returning id, amount::float8 as amount`,
    [parsed.data.details, parsed.data.quantity, parsed.data.unitPrice, purchaseBy(req)]);
  await audit(req.user!, "PURCHASE_WALLET_EXPENSE", "purchase_wallet_entries", rows[0].id, undefined, { amount: rows[0].amount, details: parsed.data.details });
  res.status(201).json({ ok: true });
});

// Names only, so a request or an arrival can be tied to a product without opening المنتجات or المخزن.
app.get("/api/purchases/products", requireAuth, requireAppPermission("purchases.view"), async (_req, res) => {
  const { rows } = await query("select id, product_name as name from products where status = 'active' order by product_name");
  res.json({ products: rows });
});

app.post("/api/purchases", requireAuth, requireAppPermission("purchases.create", "ليس لديك صلاحية لكتابة طلب شراء"), async (req, res) => {
  const parsed = purchaseCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "اكتب العدد ونوع المطلوب" });
  const productId = parsed.data.productId ?? null;
  if (productId && !(await query("select 1 from products where id=$1 and status='active'", [productId])).rows[0]) return res.status(404).json({ message: "المنتج غير موجود" });
  const { rows } = await query(
    `insert into purchase_requests (quantity, item, notes, suggested_place, requested_by, requested_by_name, requested_by_username, product_id, image_url)
     values ($1,$2,$3,$8,$4,$5,$6,$7,$9) returning ${PURCHASE_COLUMNS}`,
    [parsed.data.quantity, parsed.data.item, parsed.data.notes, req.user!.id, purchaseBy(req), purchaseSession(req)?.username ?? null, productId, parsed.data.suggestedPlace, parsed.data.imageUrl],
  );
  await audit(req.user!, "PURCHASE_REQUEST_CREATED", "purchase_requests", rows[0].id, undefined, { quantity: parsed.data.quantity, item: parsed.data.item });
  res.status(201).json({ request: purchaseView(req, rows[0]) });
});

for (const decision of ["approve", "reject"] as const) {
  app.patch(`/api/purchases/:id/${decision}`, requireAuth, requireAppPermission("purchases.approve", "ليس لديك صلاحية الموافقة على طلبات الشراء"), async (req, res) => {
    const id = String(req.params.id);
    if (!isUuid(id)) return res.status(400).json({ message: "طلب غير صحيح" });
    const parsed = purchaseRejectSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ message: "سبب غير صحيح" });
    const current = (await query("select requested_by from purchase_requests where id=$1", [id])).rows[0];
    if (!current) return res.status(404).json({ message: "الطلب غير موجود" });
    if (ownRequest(req, current.requested_by)) return res.status(403).json({ message: "لا يمكنك الموافقة على طلبك" });
    const status = decision === "approve" ? "approved" : "rejected";
    const { rows } = await query(`update purchase_requests set status=$2, decided_by_name=$3, decided_at=now(), decision_note=$4
      where id=$1 and status='pending' returning ${PURCHASE_COLUMNS}`, [id, status, purchaseBy(req), decision === "reject" ? parsed.data.note : ""]);
    if (!rows[0]) return purchaseConflict(res, id, "تم الرد على هذا الطلب بالفعل");
    await audit(req.user!, decision === "approve" ? "PURCHASE_REQUEST_APPROVED" : "PURCHASE_REQUEST_REJECTED", "purchase_requests", id, { status: "pending" }, { status, note: parsed.data.note });
    await tellRequester(rows[0], status, decision === "approve" ? "تمت الموافقة على طلب الشراء" : "تم رفض طلب الشراء",
      `${rows[0].item} (${rows[0].quantity})${decision === "reject" && parsed.data.note ? ` — ${parsed.data.note}` : ""}`);
    res.json({ request: purchaseView(req, rows[0]) });
  });
}

app.patch("/api/purchases/:id/fulfill", requireAuth, requireAppPermission("purchases.fulfill", "ليس لديك صلاحية لإقفال طلب الشراء"), async (req, res) => {
  const id = String(req.params.id);
  if (!isUuid(id)) return res.status(400).json({ message: "طلب غير صحيح" });
  const parsed = purchaseFulfillSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "اكتب سعر القطعة" });
  try {
    await assertFinancialDateOpen((sql, params = []) => query(sql, params), new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date()));
  } catch (error) {
    if ((error as { status?: number }).status === 409) return res.status(409).json({ message: (error as Error).message });
    throw error;
  }
  const { rows } = await query(
    `update purchase_requests set status='done', unit_price=$2::numeric, bought_quantity=coalesce($6::numeric, quantity),
            total_price=round(coalesce($6::numeric, quantity)*$2::numeric,2), fulfill_details=$3, fulfill_image_url=$7,
            fulfilled_by=$4, fulfilled_by_name=$5, fulfilled_at=now()
     where id=$1 and status='approved' returning ${PURCHASE_COLUMNS}`,
    [id, parsed.data.unitPrice, parsed.data.details, req.user!.id, purchaseBy(req), parsed.data.quantity ?? null, parsed.data.imageUrl],
  );
  if (!rows[0]) return purchaseConflict(res, id, "لا يمكن الشراء إلا لطلب موافق عليه ولم يُشترَ بعد");
  await audit(req.user!, "PURCHASE_REQUEST_FULFILLED", "purchase_requests", id, { status: "approved" }, { unitPrice: parsed.data.unitPrice, totalPrice: rows[0].totalPrice });
  await tellRequester(rows[0], "done", "تم الشراء", `${rows[0].item} (${rows[0].quantity}) — اضغط «استلمت» لما يوصل`);
  invalidateFinancialReads();
  res.json({ request: purchaseView(req, rows[0]) });
});

app.patch("/api/purchases/:id/receive", requireAuth, requireAppPermission("purchases.view"), async (req, res) => {
  const id = String(req.params.id);
  if (!isUuid(id)) return res.status(400).json({ message: "طلب غير صحيح" });
  const parsed = purchaseReceiveSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "اختر المنتج واكتب الكمية المستلمة" });
  const by = purchaseBy(req);
  const result = await tx(async (client) => {
    const request = (await client.query("select * from purchase_requests where id=$1 for update", [id])).rows[0];
    if (!request) return { status: 404 as const, message: "الطلب غير موجود" };
    if (!mayReceive(req, request.requested_by)) return { status: 403 as const, message: "الاستلام لصاحب الطلب أو أمين المخزن" };
    if (request.status !== "done") return { status: 409 as const, message: "الطلب لم يُشترَ بعد أو تم استلامه" };
    const bought = Number(request.bought_quantity ?? request.quantity);
    if (parsed.data.quantity > bought) return { status: 409 as const, message: `الكمية المشتراة ${bought} فقط` };
    let productId = parsed.data.productId;
    if (productId === "new") productId = (await client.query("insert into products (product_name) values ($1) returning id", [request.item])).rows[0].id as string;
    const updated = (await client.query("update products set quantity = quantity + $2::numeric where id=$1 returning quantity::float8 as quantity", [productId, parsed.data.quantity])).rows[0];
    if (!updated) return { status: 404 as const, message: "المنتج غير موجود" };
    await client.query("insert into stock_movements (product_id, change, quantity_after, reason, note, by_user_id, by_name) values ($1,$2,$3,'purchase',$4,$5,$6)",
      [productId, parsed.data.quantity, updated.quantity, `مشتريات: ${request.item}`, req.user!.id, by]);
    const row = (await client.query(`update purchase_requests set status='received', product_id=$2, received_by_name=$3, received_at=now(), received_quantity=$4
      where id=$1 returning ${PURCHASE_COLUMNS}`, [id, productId, by, parsed.data.quantity])).rows[0];
    return { status: 200 as const, row };
  });
  if (result.status !== 200) return res.status(result.status).json({ message: result.message });
  await audit(req.user!, "PURCHASE_REQUEST_RECEIVED", "purchase_requests", id, { status: "done" }, { quantity: parsed.data.quantity, productId: result.row.productId });
  res.json({ request: purchaseView(req, result.row) });
});

// المخزن: الكمية تتغير فقط من هنا، وكل تغيير له حركة مسجلة.
const stockBy = (req: express.Request) => {
  const session = req.authorizedSession ?? loadAppSessionCookie(req);
  return { username: String(session?.username || req.user!.email), name: String(session?.fullName || session?.username || req.user!.email) };
};

app.get("/api/stock", requireAuth, requireAppPermission("stock.view"), async (_req, res) => {
  res.set("Cache-Control", "no-store");
  const { rows } = await query(`select id, product_name as name, details, quantity::float8 as quantity, unit, default_price::float8 as price, status
    from products where status = 'active' order by product_name`);
  res.json({ products: rows });
});

app.get("/api/stock/threshold", requireAuth, requireAppPermission("stock.view"), async (_req, res) => {
  res.json({ threshold: await lowStockThreshold() });
});

app.put("/api/stock/threshold", requireAuth, requireAppPermission("stock.adjust"), async (req, res) => {
  const parsed = z.object({ threshold: z.number().min(0).max(1_000_000).nullable() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "اكتب رقم صحيح" });
  await saveLowStockThreshold(parsed.data.threshold, req.user!.email);
  res.json({ threshold: parsed.data.threshold });
});

app.get("/api/stock/movements", requireAuth, requireAppPermission("stock.view"), async (req, res) => {
  const productId = typeof req.query.productId === "string" && z.string().uuid().safeParse(req.query.productId).success ? req.query.productId : null;
  const { rows } = await query(`select m.id, m.product_id as "productId", p.product_name as "productName", m.change::float8 as change,
      m.quantity_after::float8 as "quantityAfter", m.reason, m.note, m.by_name as "byName", m.created_at as "createdAt"
    from stock_movements m join products p on p.id = m.product_id
    where ($1::uuid is null or m.product_id = $1::uuid) order by m.created_at desc limit 200`, [productId]);
  res.json({ movements: rows });
});

app.post("/api/stock/:id/adjust", requireAuth, requireAppPermission("stock.adjust", "ليس لديك صلاحية لتغيير كمية المخزن"), async (req, res) => {
  const id = String(req.params.id);
  if (!z.string().uuid().safeParse(id).success) return res.status(400).json({ message: "منتج غير صحيح" });
  const parsed = stockAdjustSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "اكتب الكمية (موجب للإضافة وسالب للسحب)" });
  const by = stockBy(req);
  const result = await tx(async (client) => {
    const before = (await client.query("select quantity::float8 as quantity from products where id=$1 for update", [id])).rows[0];
    if (!before) return { status: 404 as const };
    const updated = (await client.query("update products set quantity = quantity + $2::numeric where id=$1 and quantity + $2::numeric >= 0 returning quantity::float8 as quantity", [id, parsed.data.change])).rows[0];
    if (!updated) return { status: 409 as const, quantity: before.quantity };
    await client.query("insert into stock_movements (product_id, change, quantity_after, reason, note, by_user_id, by_name) values ($1,$2,$3,'adjust',$4,$5,$6)",
      [id, parsed.data.change, updated.quantity, parsed.data.note, req.user!.id, by.name]);
    return { status: 200 as const, before: before.quantity, after: updated.quantity };
  });
  if (result.status === 404) return res.status(404).json({ message: "المنتج غير موجود" });
  if (result.status === 409) return res.status(409).json({ message: `الكمية المتاحة ${result.quantity} فقط` });
  await audit(req.user!, "STOCK_ADJUSTED", "products", id, { quantity: result.before }, { quantity: result.after, change: parsed.data.change, note: parsed.data.note });
  res.json({ quantity: result.after });
});

app.get("/api/stock/requests", requireAuth, requireAppPermission("stock.view"), async (req, res) => {
  res.set("Cache-Control", "no-store");
  const session = req.authorizedSession ?? loadAppSessionCookie(req);
  const all = appSessionHasPermission(session ?? null, "stock.fulfill");
  const { rows } = await query(`select ${STOCK_REQUEST_SELECT} from stock_requests r join products p on p.id = r.product_id
    where ($1::boolean or lower(r.requested_by_username) = lower($2)) order by (r.status = 'pending') desc, r.requested_at desc limit 500`, [all, stockBy(req).username]);
  res.json({ requests: rows });
});

app.post("/api/stock/requests", requireAuth, requireAppPermission("stock.request", "ليس لديك صلاحية لطلب منتج من المخزن"), async (req, res) => {
  const parsed = stockRequestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "اختر المنتج واكتب الكمية" });
  if (!(await query("select 1 from products where id=$1 and status='active'", [parsed.data.productId])).rows[0]) return res.status(404).json({ message: "المنتج غير موجود" });
  const by = stockBy(req);
  const { rows } = await query<{ id: string }>("insert into stock_requests (product_id, quantity, notes, requested_by_username, requested_by_name) values ($1,$2,$3,$4,$5) returning id",
    [parsed.data.productId, parsed.data.quantity, parsed.data.notes, by.username, by.name]);
  await audit(req.user!, "STOCK_REQUEST_CREATED", "stock_requests", rows[0].id, undefined, parsed.data);
  res.status(201).json({ id: rows[0].id, status: "pending" });
});

app.patch("/api/stock/requests/:id/approve", requireAuth, requireAppPermission("stock.fulfill", "ليس لديك صلاحية للرد على طلبات المخزن"), async (req, res) => {
  const id = String(req.params.id);
  if (!z.string().uuid().safeParse(id).success) return res.status(400).json({ message: "طلب غير صحيح" });
  const by = stockBy(req);
  const result = await tx(async (client) => {
    const request = (await client.query("select r.*, p.product_name from stock_requests r join products p on p.id = r.product_id where r.id=$1 for update of r", [id])).rows[0];
    if (!request) return { status: 404 as const };
    if (request.status !== "pending") return { status: 409 as const, message: "تم الرد على هذا الطلب بالفعل" };
    const updated = (await client.query("update products set quantity = quantity - $2::numeric where id=$1 and quantity >= $2::numeric returning quantity::float8 as quantity", [request.product_id, request.quantity])).rows[0];
    if (!updated) {
      const cur = (await client.query("select quantity::float8 as quantity from products where id=$1", [request.product_id])).rows[0];
      return { status: 409 as const, message: `الكمية المتاحة ${cur?.quantity ?? 0} فقط` };
    }
    await client.query("update stock_requests set status='available', decided_by_name=$2, decided_at=now() where id=$1", [id, by.name]);
    await client.query("insert into stock_movements (product_id, change, quantity_after, reason, note, request_id, by_user_id, by_name) values ($1,$2,$3,'request',$4,$7,$5,$6)",
      [request.product_id, -Number(request.quantity), updated.quantity, `طلب ${request.requested_by_name}`, req.user!.id, by.name, id]);
    return { status: 200 as const, request };
  });
  if (result.status === 404) return res.status(404).json({ message: "الطلب غير موجود" });
  if (result.status === 409) return res.status(409).json({ message: result.message });
  const r = result.request;
  await audit(req.user!, "STOCK_REQUEST_APPROVED", "stock_requests", id, { status: "pending" }, { status: "available", quantity: Number(r.quantity) });
  await privateNotice(r.requested_by_username, `stock:${id}:available`, "stock", "متوفر", `${r.product_name} (${Number(r.quantity)}) متوفر في المخزن`, "stock", id).catch(() => undefined);
  res.json({ ok: true });
});

app.patch("/api/stock/requests/:id/reject", requireAuth, requireAppPermission("stock.fulfill", "ليس لديك صلاحية للرد على طلبات المخزن"), async (req, res) => {
  const id = String(req.params.id);
  if (!z.string().uuid().safeParse(id).success) return res.status(400).json({ message: "طلب غير صحيح" });
  const parsed = stockRejectSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ message: "ملاحظة غير صحيحة" });
  const { rows } = await query(`update stock_requests set status='rejected', decided_by_name=$2, decided_at=now(), decision_note=$3
    where id=$1 and status='pending' returning requested_by_username, quantity::float8 as quantity, (select product_name from products where id=product_id) as product_name`, [id, stockBy(req).name, parsed.data.note]);
  if (!rows[0]) return res.status(409).json({ message: "الطلب غير موجود أو تم الرد عليه" });
  await audit(req.user!, "STOCK_REQUEST_REJECTED", "stock_requests", id, { status: "pending" }, { status: "rejected", note: parsed.data.note });
  await privateNotice(String(rows[0].requested_by_username), `stock:${id}:rejected`, "stock", "تم رفض طلب المخزن", `${rows[0].product_name}${parsed.data.note ? ` · ${parsed.data.note}` : ""}`, "stock", id).catch(() => undefined);
  res.json({ ok: true });
});

app.get("/api/notifications", requireAuth, async (req, res) => {
  const username = loadAppSessionCookie(req)?.username;
  if (!username) return res.status(401).json({ message: "Unauthorized" });
  const result=await notificationsFor(username);
  if(result.notifications.some(n=>n.kind==="finance")){
    const state=await maintenanceStatus(req).catch(()=>({unlocked:false}));
    if(!state.unlocked){result.notifications=result.notifications.filter(n=>n.kind!=="finance");result.unreadCount=result.notifications.filter(n=>!n.read_at).length;}
  }
  res.json(result);
});

app.patch("/api/notifications/read-all", requireAuth, async (req, res) => {
  const username = loadAppSessionCookie(req)?.username;
  if (!username) return res.status(401).json({ message: "Unauthorized" });
  await readAllNotifications(username);
  res.json({ ok: true });
});

app.patch("/api/notifications/:id/read", requireAuth, async (req, res) => {
  const username = loadAppSessionCookie(req)?.username;
  if (!username) return res.status(401).json({ message: "Unauthorized" });
  const id = param(req.params.id);
  if (!z.string().uuid().safeParse(id).success) return res.status(400).json({ message: "Invalid notification" });
  if (!await readNotification(username, id)) return res.status(404).json({ message: "Notification not found" });
  res.json({ ok: true });
});

function requireAppPermission(permission: PermissionKey, deniedMessage = "غير مصرح لك بتنفيذ هذا الإجراء") {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const session = loadAppSessionCookie(req);
    if (!session) return res.status(401).json({ message: "يجب تسجيل الدخول أولا." });
    if (!appSessionHasPermission(session, permission)) return res.status(403).json({ message: deniedMessage });
    return next();
  };
}

const permissionOverridesSchema = z.object({
  allow: z.array(z.string()).default([]),
  deny: z.array(z.string()).default([]),
}).default({ allow: [], deny: [] });

const userAdminSchema = z.object({
  username: z.string().min(1),
  name: z.string().min(1),
  password: z.string().min(4).optional(),
  roleId: z.string().min(1),
  status: z.enum(["active", "inactive"]).default("active"),
  mustChangePassword: z.boolean().default(false),
  permissionOverrides: permissionOverridesSchema,
});

const roleAdminSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional().default(""),
  status: z.enum(["active", "inactive"]).default("active"),
  permissions: z.array(z.string()).default([]),
});

app.post("/api/auth/login", async (req, res) => {
  const parsed = z.object({ username: z.string().min(1), password: z.string().min(1), stayLoggedIn: z.boolean().optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "اسم المستخدم وكلمة المرور مطلوبان." });
  const username = parsed.data.username.trim().toLowerCase();
  const profile = await loadProfile(username);
  if (!profile || profile.is_active === false || ((config.nodeEnv==='production'||Boolean(process.env.VERCEL))&&profile.source==='seeded')) return res.status(401).json({ error: "اسم المستخدم أو كلمة المرور غير صحيحة." });
  if (!passwordValid(profile, parsed.data.password)) return res.status(401).json({ error: "اسم المستخدم أو كلمة المرور غير صحيحة." });
  const { session, maxAge } = await makeSession(profile, parsed.data.stayLoggedIn);
  if (profile.source==='supabase' && config.supabaseUrl && config.supabaseServiceKey && profile.id) {
    supabaseRest(`users_profile?id=eq.${encodeURIComponent(profile.id)}`, {
      method: "PATCH",
      body: JSON.stringify({ last_login_at: new Date().toISOString() }),
    }).catch((error) => console.warn("Supabase users_profile last_login_at update failed.", error));
  }
  setAppSessionCookie(res, session, maxAge);
  return res.json({ ok: true, session, mustChangePassword: session.mustChangePassword === true });
});

app.post("/api/auth/change-password", requireAuth, async (req, res) => {
  const parsed = z.object({ oldPassword: z.string().min(1), newPassword: z.string().min(4) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "كلمة المرور القديمة مطلوبة وكلمة المرور الجديدة يجب ألا تقل عن 4 أحرف." });
  const profile = await findProfileByEmail(req.user!.email);
  if (!profile || profile.is_active === false) return res.status(404).json({ error: "المستخدم غير موجود." });
  if (!passwordValid(profile, parsed.data.oldPassword)) return res.status(401).json({ error: "كلمة المرور القديمة غير صحيحة." });
  try {
    const updated = await persistProfilePassword(profile, parsed.data.newPassword, false);
    const { session: nextSession, maxAge } = await makeSession(updated, true);
    setAppSessionCookie(res, nextSession, maxAge);
    res.clearCookie("zunion_password_code");
    await audit(req.user!, "PASSWORD_CHANGED", "auth", updated.id || profile.id, undefined, { username: profile.username });
    return res.json({ ok: true, session: nextSession });
  } catch (error) {
    return res.status(500).json({ error: error instanceof Error ? error.message : "تعذر تغيير كلمة المرور حالياً. حاول مرة أخرى" });
  }
});

/** Recovery requests identify the account by username (`email` is still accepted for older clients). */
const recoveryBase = z.object({
  username: z.string().min(1).max(100).optional(),
  email: z.string().min(1).max(254).optional(),
});
function recoveryIdentifier(data: { username?: string; email?: string }) {
  return (data.username ?? data.email ?? "").trim().toLowerCase();
}

const ADMIN_EMAIL_KEY = "admin_recovery_email";

async function ensureAppSettingsTable() {
  await query(`create table if not exists app_settings (
    key text primary key,
    value text not null,
    updated_at timestamptz not null default now(),
    updated_by text
  )`);
}

/**
 * Where password-recovery codes are delivered: the address a Master saved in Settings,
 * falling back to the PASSWORD_CHANGE_EMAIL environment value.
 */
async function getAdminRecoveryEmail(): Promise<{ email: string; source: "settings" | "default"; updatedAt?: string; updatedBy?: string | null }> {
  try {
    const { rows } = await query<{ value: string; updated_at: string; updated_by: string | null }>(
      "select value, updated_at, updated_by from app_settings where key = $1 limit 1",
      [ADMIN_EMAIL_KEY],
    );
    if (rows[0]?.value) return { email: rows[0].value, source: "settings", updatedAt: rows[0].updated_at, updatedBy: rows[0].updated_by };
  } catch (error) {
    console.warn("admin recovery email lookup failed; using default.", error instanceof Error ? error.message : error);
  }
  return { email: config.resend.passwordChangeEmail, source: "default" };
}

function requireMasterSession(req: express.Request, res: express.Response, next: express.NextFunction) {
  const session = loadAppSessionCookie(req);
  if (!session) return res.status(401).json({ message: "يجب تسجيل الدخول أولا." });
  // Deliberately role-based (not a delegable permission): only a Master may read or change this.
  if (session.role !== "Master") return res.status(403).json({ message: "هذا الإعداد متاح لحساب Master فقط" });
  return next();
}

app.get("/api/settings/admin-email", requireMasterSession, async (_req, res) => {
  const current = await getAdminRecoveryEmail();
  return res.json({ email: current.email, source: current.source, updatedAt: current.updatedAt ?? null, updatedBy: current.updatedBy ?? null });
});

app.put("/api/settings/admin-email", requireMasterSession, async (req, res) => {
  const session = loadAppSessionCookie(req)!;
  const parsed = z.object({ email: z.string().trim().toLowerCase().email().max(254), currentPassword: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "اكتب بريدًا إلكترونيًا صحيحًا وكلمة مرورك الحالية" });
  const actor = (session.username || "").trim().toLowerCase();
  if (rateLimited(`admin-email:${actor}`, resetAttemptRate, 10)) {
    return res.status(429).json({ message: "محاولات كثيرة. حاول مرة أخرى لاحقاً" });
  }
  try {
    // Recovery codes grant account takeover, so re-confirm the acting Master's own password.
    const profile = await loadProfile(actor);
    if (!profile || profile.is_active === false || !passwordValid(profile, parsed.data.currentPassword)) {
      return res.status(401).json({ message: "كلمة المرور الحالية غير صحيحة" });
    }
    const before = await getAdminRecoveryEmail();
    await ensureAppSettingsTable();
    await query(
      `insert into app_settings (key, value, updated_at, updated_by) values ($1, $2, now(), $3)
       on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`,
      [ADMIN_EMAIL_KEY, parsed.data.email, actor],
    );
    await audit(null, "ADMIN_RECOVERY_EMAIL_CHANGED", "app_settings", undefined, { email: before.email }, { email: parsed.data.email, by: actor }).catch(() => undefined);
    return res.json({ ok: true, email: parsed.data.email });
  } catch (error) {
    console.error("admin recovery email update failed", error instanceof Error ? error.message : String(error));
    return res.status(500).json({ message: "تعذر حفظ البريد، يرجى المحاولة مرة أخرى" });
  }
});

app.get("/api/payment-methods", requireAuth, async (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ methods: await getPaymentMethods() });
});

app.post("/api/payment-methods", requireMasterSession, async (req, res) => {
  const parsed = z.object({ label: z.string().trim().min(1).max(40) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "اكتب اسم طريقة الدفع" });
  const { label } = parsed.data;
  const list = await getPaymentMethods();
  const same = (text: string) => text.trim().toLowerCase() === label.toLowerCase();
  if (list.some((method) => same(method.label) || same(method.value))) return res.status(409).json({ message: "طريقة الدفع موجودة بالفعل" });
  if (list.length >= 30) return res.status(409).json({ message: "وصلت للحد الأقصى لطرق الدفع" });
  // The name is also the stored value, so every screen can show it without a lookup.
  const methods = [...list, { value: label, label }];
  await savePaymentMethods(methods, String(loadAppSessionCookie(req)!.username));
  await audit(req.user!, "PAYMENT_METHOD_ADDED", "app_settings", undefined, undefined, { label });
  res.status(201).json({ methods });
});

app.delete("/api/payment-methods/:value", requireMasterSession, async (req, res) => {
  const list = await getPaymentMethods();
  const target = list.find((method) => method.value === String(req.params.value));
  if (!target) return res.status(404).json({ message: "طريقة الدفع غير موجودة" });
  if (list.length === 1) return res.status(409).json({ message: "لازم تفضل طريقة دفع واحدة على الأقل" });
  const methods = list.filter((method) => method !== target);
  await savePaymentMethods(methods, String(loadAppSessionCookie(req)!.username));
  await audit(req.user!, "PAYMENT_METHOD_DELETED", "app_settings", undefined, target, undefined);
  res.json({ methods });
});

app.post("/api/auth/forgot-password", async (req, res) => {
  const parsed = recoveryBase.safeParse(req.body);
  if (!parsed.success || !recoveryIdentifier(parsed.data)) return res.status(400).json({ error: "اسم المستخدم مطلوب." });
  const email = recoveryIdentifier(parsed.data);
  if (rateLimited(email, passwordCodeRate, 5)) {
    return res.status(429).json({ error: "تم إرسال عدد كبير من الطلبات. حاول مرة أخرى لاحقاً" });
  }

  const profile = await findProfileByEmail(email);
  if (!profile) {
    audit(null, "PASSWORD_RESET_REQUESTED", "auth", undefined, undefined, { email, matched: false }).catch(() => undefined);
    return res.json({ ok: true });
  }
  const username = profile.username.trim().toLowerCase();
  const code = otpCode();
  const codeHash = hashSecret(`${username}:${code}`);
  if (profile.source==='supabase' && config.supabaseUrl && config.supabaseServiceKey) {
    try {
      await supabaseRest("password_reset_codes", {
        method: "POST",
        body: JSON.stringify([{ username, code_hash: codeHash, expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(), used: false }]),
      });
    } catch (error) {
      return res.status(503).json({error:"تعذر إنشاء كود التحقق. حاول مرة أخرى"});
    }
  } else {
    await query(
      "insert into password_reset_codes (username, code_hash, expires_at) values ($1,$2,now() + interval '10 minutes')",
      [username, codeHash],
    );
  }
  const sendTo = (await getAdminRecoveryEmail()).email;
  try {
    await sendVerificationEmail(sendTo, code, "كود استعادة كلمة مرور Zunion");
  } catch (error) {
    return res.status(500).json({ error: error instanceof Error ? error.message : "تعذر إرسال كود التحقق. تأكد من إعدادات Resend أو أضف دومين موثق." });
  }
  res.cookie("zunion_password_code", codeHash, { httpOnly: true, sameSite: "lax", secure: config.nodeEnv === "production", maxAge: 10 * 60 * 1000 });
  audit(null, "PASSWORD_RESET_REQUESTED", "auth", undefined, undefined, { email, matched: true }).catch(() => undefined);
  return res.json({ ok: true, devCode: config.otpDevMode ? code : undefined });
});

app.post("/api/auth/verify-reset-code", async (req, res) => {
  const parsed = recoveryBase.extend({ code: z.string().min(4) }).safeParse(req.body);
  if (!parsed.success || !recoveryIdentifier(parsed.data)) return res.status(400).json({ error: "اسم المستخدم وكود التحقق مطلوبان." });
  const email = recoveryIdentifier(parsed.data);
  if (rateLimited(email, resetAttemptRate, 10)) {
    return res.status(429).json({ error: "محاولات كثيرة. حاول مرة أخرى لاحقاً" });
  }
  const profile = await findProfileByEmail(email);
  if (!profile) return res.status(401).json({ error: "كود التحقق غير صحيح أو انتهت صلاحيته." });
  const username = profile.username.trim().toLowerCase();
  const codeHash = hashSecret(`${username}:${parsed.data.code}`);

  if (profile.source==='supabase' && config.supabaseUrl && config.supabaseServiceKey) {
    try {
      const rows = await supabaseRest<Array<{ id: string }>>(
        `password_reset_codes?username=eq.${encodeURIComponent(username)}&code_hash=eq.${encodeURIComponent(codeHash)}&used=eq.false&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=id&order=created_at.desc&limit=1`,
      );
      if (!rows[0]) return res.status(401).json({ error: "كود التحقق غير صحيح أو انتهت صلاحيته." });
      return res.json({ ok: true });
    } catch (error) {
      console.warn("Supabase password_reset_codes verification failed; using secure cookie fallback.", error);
      
      return res.status(401).json({ error: "كود التحقق غير صحيح أو انتهت صلاحيته." });
    }
  }

  const { rows } = await query<{ id: string }>(
    `select id from password_reset_codes where username=$1 and code_hash=$2 and used_at is null and expires_at > now() order by created_at desc limit 1`,
    [username, codeHash],
  );
  if (!rows[0]) return res.status(401).json({ error: "كود التحقق غير صحيح أو انتهت صلاحيته." });
  return res.json({ ok: true });
});

app.post("/api/auth/reset-password", async (req, res) => {
  const parsed = recoveryBase.extend({ code: z.string().min(4), newPassword: z.string().min(4) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "كل الحقول مطلوبة وكلمة المرور الجديدة يجب ألا تقل عن 4 أحرف." });
  const email = recoveryIdentifier(parsed.data);
  if (!email) return res.status(400).json({ error: "اسم المستخدم مطلوب." });
  if (rateLimited(email, resetAttemptRate, 10)) {
    return res.status(429).json({ error: "محاولات كثيرة. حاول مرة أخرى لاحقاً" });
  }
  const profile = await findProfileByEmail(email);
  if (!profile) return res.status(401).json({ error: "كود التحقق غير صحيح أو انتهت صلاحيته." });
  const username = profile.username.trim().toLowerCase();
  const codeHash = hashSecret(`${username}:${parsed.data.code}`);

  let result = false;
  if (profile.source==='supabase' && config.supabaseUrl && config.supabaseServiceKey) {
    try {
      const rows = await supabaseRest<Array<{ id: string }>>(
        `password_reset_codes?username=eq.${encodeURIComponent(username)}&code_hash=eq.${encodeURIComponent(codeHash)}&used=eq.false&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=id&order=created_at.desc&limit=1`,
      );
      result = Boolean(rows[0]);
      if (rows[0]) {
        await supabaseRest(`password_reset_codes?id=eq.${rows[0].id}`, { method: "PATCH", body: JSON.stringify({ used: true }) });
      }
    } catch (error) {
      console.warn("Supabase password_reset_codes verification failed; using secure cookie fallback.", error);
      result = false;
    }
  } else {
    result = await tx(async (client) => {
      const code = await client.query<{ id: string }>(
        `select id from password_reset_codes
         where username=$1 and code_hash=$2 and used_at is null and expires_at > now()
         order by created_at desc limit 1 for update`,
        [username, codeHash],
      );
      if (!code.rows[0]) return false;
      await client.query("update password_reset_codes set used_at = now() where id = $1", [code.rows[0].id]);
      return true;
    });
  }

  if (!result) return res.status(401).json({ error: "كود التحقق غير صحيح أو انتهت صلاحيته." });
  try {
    const updated = await persistProfilePassword(profile, parsed.data.newPassword, false);
    if (updated.id) {
      await query("delete from sessions where user_id = $1", [updated.id]).catch(() => undefined);
    }
  } catch (error) {
    return res.status(500).json({ error: error instanceof Error ? error.message : "تعذر تغيير كلمة المرور حالياً. حاول مرة أخرى" });
  }
  res.clearCookie("zunion_password_code");
  res.clearCookie("zunion_app_session");
  audit(null, "PASSWORD_RESET", "auth", profile.id, undefined, { username, email }).catch(() => undefined);
  return res.json({ ok: true });
});

app.post("/api/auth/mandatory-change-password", async (req, res) => {
  const session = loadAppSessionCookie(req) as { username?: string; role?: string } | null;
  if (!session?.username) return res.status(401).json({ error: "انتهت الجلسة. سجل الدخول مرة أخرى" });
  const parsed = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(4),
    confirmPassword: z.string().min(4),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "كلمة المرور الجديدة يجب أن تكون 4 أحرف على الأقل" });
  if (parsed.data.newPassword.trim() !== parsed.data.newPassword || !parsed.data.newPassword.trim()) return res.status(400).json({ error: "كلمة المرور الجديدة يجب أن تكون 4 أحرف على الأقل" });
  if (parsed.data.newPassword !== parsed.data.confirmPassword) return res.status(400).json({ error: "كلمتا المرور غير متطابقتين" });

  const profile = await loadProfile(session.username);
  if (!profile || profile.is_active === false) return res.status(404).json({ error: "المستخدم غير موجود." });
  if (!passwordValid(profile, parsed.data.currentPassword)) return res.status(401).json({ error: "كلمة المرور الحالية غير صحيحة" });

  const tokenVersion = nextTokenVersion(profile.token_version);
  let updated: AppUser;
  try {
    updated = await persistProfilePassword(profile, parsed.data.newPassword, false, tokenVersion);
  } catch (error) {
    return res.status(500).json({ error: error instanceof Error ? error.message : "تعذر تغيير كلمة المرور حالياً. حاول مرة أخرى" });
  }
  const { session: nextSession, maxAge } = await makeSession(updated, true);
  setAppSessionCookie(res, nextSession, maxAge);
  audit(null, "PASSWORD_CHANGED", "auth", updated.id || profile.id, undefined, { username: profile.username }).catch(() => undefined);
  return res.json({ ok: true, session: nextSession });
});

app.post("/api/auth/logout", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const raw = req.cookies?.zunion_app_session;
  const session = typeof raw === "string" ? verifyAppSession(raw) : null;
  try { if (appSessionLive(session)) await revokeSession(session); }
  catch { return res.status(503).json({message:"تعذر تسجيل الخروج. حاول مرة أخرى."}); }
  const attributes = {path:"/",httpOnly:true,sameSite:"lax" as const,secure:config.nodeEnv === "production"};
  res.set("Clear-Site-Data", '"cache"');
  res.clearCookie("zunion_app_session",attributes);
  res.clearCookie("zunion_password_code",attributes);
  return res.json({ ok: true });
});

app.get("/api/auth/me", requireAuth, async (req, res) => {
  res.set("Cache-Control", "no-store");
  const user = req.user as { id?: string; email: string; role: string };
  try {
    const profile = await findProfileByEmail(user.email);
    if (profile) {
      const session = (await makeSession(profile, true)).session;
      const previous = loadAppSessionCookie(req);
      if (previous) { session.sessionId = sessionIdentity(previous); session.expiresAt = previous.expiresAt ?? session.expiresAt; session.loggedInAt = previous.loggedInAt ?? session.loggedInAt; }
      setAppSessionCookie(res, session, Math.max(0, new Date(session.expiresAt).getTime() - Date.now()));
      return res.json({ user, session });
    }
  } catch (error) {
    console.warn("me: profile lookup failed; returning minimal session.", error instanceof Error ? error.message : error);
  }
  return res.json({ user });
});

app.get("/api/users", requireAppPermission("users.view"), async (_req, res) => {
  try {
    const users = await supabaseRest("users_profile?select=id,username,full_name,email,role,is_active,must_change_password,permission_overrides,created_at,last_login_at&order=created_at.desc");
    return res.json({ users });
  } catch (error) {
    if(config.supabaseUrl && config.supabaseServiceKey)return res.status(503).json({message:"تعذر تحميل المستخدمين من مصدر الصلاحيات"});
    try {
      const { rows } = await query(
        `select id, username, full_name, email, role::text as role, is_active, must_change_password, permission_overrides, created_at, last_login_at
         from users order by created_at desc`,
      );
      return res.json({ users: rows });
    } catch (localError) {
      return res.status(500).json({ message: "تعذر تحميل المستخدمين", details: localError instanceof Error ? localError.message : String(localError) });
    }
  }
});

type CreatedUserRow = { id: string; username: string; full_name?: string | null; email?: string | null; role: string; is_active?: boolean; must_change_password?: boolean; permission_overrides?: unknown; created_at?: string };

/** True when the failure came from Postgres/PostgREST reporting a unique-key violation. */
function isUniqueViolation(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  return /23505|duplicate key|already exists/i.test(text) || (error as { code?: string } | null)?.code === "23505";
}

/** True when the Supabase REST call never produced an HTTP response (DNS/network/unreachable/missing env). */
function isSupabaseUnreachable(error: unknown) {
  if (!(error instanceof Error)) return false;
  if (error.message === "Supabase server env vars are missing.") return true;
  return error.name === "TypeError" || /fetch failed|ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|network/i.test(error.message);
}

app.post("/api/users", requireAppPermission("users.create", "ليس لديك صلاحية لإضافة مستخدم"), async (req, res) => {
  const parsed = userAdminSchema.extend({ password: z.string().min(4) }).safeParse(req.body);
  if (!parsed.success) {
    const passwordIssue = parsed.error.issues.some((issue) => issue.path[0] === "password");
    return res.status(400).json({
      message: passwordIssue ? "كلمة المرور لا تستوفي شروط الأمان (4 أحرف على الأقل)" : "بيانات المستخدم غير صحيحة",
    });
  }
  const username = parsed.data.username.trim().toLowerCase();
  const fullName = parsed.data.name.trim();
  const email = `${username.replace(/\s+/g, ".")}@zunion.local`;
  if (!username || !fullName) return res.status(400).json({ message: "بيانات المستخدم غير صحيحة" });
  try {
    validatePermissions(parsed.data.permissionOverrides.allow);
    validatePermissions(parsed.data.permissionOverrides.deny);
  } catch {
    return res.status(400).json({ message: "الصلاحيات المحددة غير صحيحة" });
  }

  const useSupabase = Boolean(config.supabaseUrl && config.supabaseServiceKey);
  const salt = randomToken(12);
  const password_hash = passwordHash(parsed.data.password, salt);
  const overrides = parsed.data.permissionOverrides;
  const isActive = parsed.data.status === "active";
  const mustChange = parsed.data.mustChangePassword;

  try {
    // Usernames must be unique across BOTH stores, whichever one is reachable.
    try {
      const { rows } = await query<{ id: string }>(
        "select id from users where lower(username) = $1 or lower(email) = $2 limit 1",
        [username, email],
      );
      if (rows[0]) return res.status(409).json({ message: "اسم المستخدم موجود بالفعل" });
    } catch (error) {
      console.warn("create user: local duplicate check failed", error instanceof Error ? error.message : error);
    }

    let created: CreatedUserRow | null = null;
    let supabaseUnreachable = !useSupabase;
    if (useSupabase) {
      try {
        const exists = await supabaseRest<Array<{ id: string }>>(`users_profile?username=eq.${encodeURIComponent(username)}&select=id`);
        if (exists[0]) return res.status(409).json({ message: "اسم المستخدم موجود بالفعل" });
        const rows = await supabaseRest<CreatedUserRow[]>("users_profile", {
          method: "POST",
          body: JSON.stringify([{
            username,
            full_name: fullName,
            email,
            role: parsed.data.roleId,
            password_salt: salt,
            password_hash,
            is_active: isActive,
            must_change_password: mustChange,
            permission_overrides: overrides,
          }]),
        });
        created = rows[0] ?? null;
      } catch (error) {
        if (isUniqueViolation(error)) return res.status(409).json({ message: "اسم المستخدم موجود بالفعل" });
        throw error;
      }
    }

    // Local Postgres is the fallback when Supabase is unreachable, and a best-effort mirror otherwise
    // (login and the user list already fall back to it, so both stores stay usable).
    try {
      const { rows } = await query<CreatedUserRow>(
        `insert into users (email, role, username, full_name, password_salt, password_hash, must_change_password, is_active, permission_overrides)
         values ($1, $2::user_role, $3, $4, $5, $6, $7, $8, $9::jsonb)
         on conflict do nothing
         returning id, username, full_name, email, role::text as role, is_active, must_change_password, permission_overrides, created_at`,
        [email, parsed.data.roleId, username, fullName, salt, password_hash, mustChange, isActive, JSON.stringify(overrides)],
      );
      if (!created) {
        if (!rows[0]) return res.status(409).json({ message: "اسم المستخدم موجود بالفعل" });
        created = rows[0];
      }
    } catch (error) {
      if (supabaseUnreachable || !created) throw error;
      console.warn("create user: local mirror insert failed", error instanceof Error ? error.message : error);
    }

    await audit(null, "USER_CREATED", "users_profile", created?.id, undefined, { username, role: parsed.data.roleId }).catch(() => undefined);
    const { password_hash: _hash, password_salt: _salt, ...safe } = (created ?? {}) as Record<string, unknown>;
    return res.status(201).json({ user: safe });
  } catch (error) {
    // Log the real reason server-side (never the password or hash); keep the client message generic.
    console.error("create user failed", { username, role: parsed.data.roleId, message: error instanceof Error ? error.message : String(error) });
    if (isUniqueViolation(error)) return res.status(409).json({ message: "اسم المستخدم موجود بالفعل" });
    if (/invalid input value for enum user_role/i.test(error instanceof Error ? error.message : "")) return res.status(400).json({ message: "الدور المحدد غير مدعوم" });
    return res.status(500).json({ message: "حدث خطأ أثناء حفظ المستخدم، يرجى المحاولة مرة أخرى" });
  }
});

/**
 * The admin user routes are guarded by requireAppPermission (session cookie), which does NOT
 * populate req.user (only requireAuth does). Self-protection therefore compares the session's
 * username/email with the target account instead of reading req.user.id.
 */
function isCurrentAccount(req: express.Request, profile: { username?: string | null; email?: string | null }) {
  const session = loadAppSessionCookie(req);
  if (!session) return false;
  const sessionUser = (session.username || "").trim().toLowerCase();
  const sessionEmail = (session.email || "").trim().toLowerCase();
  const targetUser = (profile.username || "").trim().toLowerCase();
  const targetEmail = (profile.email || "").trim().toLowerCase();
  return Boolean((sessionUser && targetUser === sessionUser) || (sessionEmail && targetEmail === sessionEmail));
}

async function loadTargetUser(id: string) {
  if (!id || id === "undefined" || id === "null") throw guardedError("معرّف المستخدم غير صالح", 400);
  const profile = await loadProfileById(id);
  if (!profile) throw guardedError("تعذر العثور على حساب المستخدم", 404);
  return profile;
}

const LOCAL_USER_COLUMNS: Record<string, string> = {
  username: "$",
  full_name: "$",
  role: "$::user_role",
  is_active: "$",
  must_change_password: "$",
  permission_overrides: "$::jsonb",
};

/**
 * Applies a change to the account in every store that holds it. Supabase users_profile is tried
 * first; the local users table is the fallback (and mirror), matching how login and the user list
 * already read accounts. Accounts are matched by id for their own store and by username for the other.
 */
async function updateUserRecord(profile: { id?: string; username?: string | null; source?: string }, body: Record<string, unknown>) {
  const username = (profile.username || "").trim().toLowerCase();
  let touched = false;
  let supabaseError: unknown = null;
  if (config.supabaseUrl && config.supabaseServiceKey) {
    try {
      const filter = profile.source === "supabase" && profile.id ? `id=eq.${encodeURIComponent(profile.id)}` : `username=eq.${encodeURIComponent(username)}`;
      const rows = await supabaseRest<unknown[]>(`users_profile?${filter}`, { method: "PATCH", body: JSON.stringify(body) });
      if (!Array.isArray(rows) || !rows.length) throw guardedError("لم يؤكد مصدر الصلاحيات التغيير",409);
      touched = true;
    } catch (error) {
      throw error;
    }
  }
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, value] of Object.entries(body)) {
    const template = LOCAL_USER_COLUMNS[key];
    if (!template) continue;
    values.push(key === "permission_overrides" ? JSON.stringify(value) : value);
    sets.push(`${key} = ${template.replace("$", `$${values.length}`)}`);
  }
  if (sets.length) {
    try {
      values.push(profile.id ?? null, username);
      const { rowCount } = await query(
        `update users set ${sets.join(", ")} where id::text = $${values.length - 1} or lower(username) = $${values.length}`,
        values,
      );
      if ((rowCount ?? 0) > 0) touched = true;
    } catch (error) {
      if (!touched) throw error;
      console.warn("update user: local mirror update failed", error instanceof Error ? error.message : error);
    }
  }
  if (!touched) throw supabaseError ?? guardedError("تعذر العثور على حساب المستخدم", 404);
}

/** Deletes the account from every store. Business rows keep their data (FKs are ON DELETE SET NULL). */
async function deleteUserRecord(profile: { id?: string; username?: string | null; source?: string }) {
  const username = (profile.username || "").trim().toLowerCase();
  let touched = false;
  let supabaseError: unknown = null;
  if (config.supabaseUrl && config.supabaseServiceKey) {
    try {
      const filter = profile.source === "supabase" && profile.id ? `id=eq.${encodeURIComponent(profile.id)}` : `username=eq.${encodeURIComponent(username)}`;
      const rows = await supabaseRest<unknown[]>(`users_profile?${filter}`, { method: "DELETE" });
      if (!Array.isArray(rows) || !rows.length) throw guardedError("لم يؤكد مصدر الصلاحيات التغيير",409);
      touched = true;
    } catch (error) {
      throw error;
    }
  }
  try {
    const { rowCount } = await query(`delete from users where id::text = $1 or lower(username) = $2`, [profile.id ?? null, username]);
    if ((rowCount ?? 0) > 0) touched = true;
  } catch (error) {
    if (!touched) throw error;
    console.warn("delete user: local mirror delete failed", error instanceof Error ? error.message : error);
  }
  if (!touched) throw supabaseError ?? guardedError("تعذر العثور على حساب المستخدم", 404);
}

function actingUsername(req: express.Request) {
  return loadAppSessionCookie(req)?.username ?? null;
}

app.patch("/api/users/:id", requireAppPermission("users.edit"), async (req, res) => {
  const id = param(req.params.id);
  const parsed = userAdminSchema.omit({ password: true }).partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "بيانات المستخدم غير صحيحة" });
  try {
    const target = await loadTargetUser(id);
    if (isCurrentAccount(req, target)) throw guardedError("لا يمكنك تعديل حسابك الحالي", 403);
    await assertMasterNotOrphaned(
      id,
      parsed.data.roleId,
      parsed.data.status ? parsed.data.status === "active" : undefined,
    );
    if (parsed.data.permissionOverrides) {
      validatePermissions(parsed.data.permissionOverrides.allow);
      validatePermissions(parsed.data.permissionOverrides.deny);
    }
    const body: Record<string, unknown> = {};
    if (parsed.data.username) body.username = parsed.data.username.trim().toLowerCase();
    if (parsed.data.name) body.full_name = parsed.data.name.trim();
    if (parsed.data.roleId) body.role = parsed.data.roleId;
    if (parsed.data.status) body.is_active = parsed.data.status === "active";
    if (typeof parsed.data.mustChangePassword === "boolean") body.must_change_password = parsed.data.mustChangePassword;
    if (parsed.data.permissionOverrides) body.permission_overrides = parsed.data.permissionOverrides;
    await updateUserRecord(target, body);
    await audit(null, parsed.data.roleId ? "USER_ROLE_CHANGED" : "USER_UPDATED", "users_profile", id, undefined, { ...body, by: actingUsername(req) }).catch(() => undefined);
    return res.json({ ok: true });
  } catch (error) {
    return sendUserRouteError(res, error, "تعذر تحديث المستخدم");
  }
});

app.post("/api/users/:id/reset-password", requireAppPermission("users.resetPassword"), async (req, res) => {
  const id = param(req.params.id);
  const parsed = z.object({ password: z.string().min(4), mustChangePassword: z.boolean().default(false) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "كلمة المرور الجديدة غير صحيحة", issues: parsed.error.issues });
  try {
    const profile = await loadProfileById(id);
    if (!profile) return res.status(404).json({ message: "تعذر العثور على حساب تسجيل الدخول لهذا المستخدم" });
    const updated = await persistProfilePassword(profile, parsed.data.password, parsed.data.mustChangePassword);
    await audit(null, "PASSWORD_RESET_BY_MASTER", "users_profile", updated.id || id, undefined, { mustChangePassword: parsed.data.mustChangePassword });
    return res.json({ ok: true });
  } catch (error) {
    return res.status(500).json({ message: "تعذر تغيير كلمة المرور", details: error instanceof Error ? error.message : String(error) });
  }
});

app.post("/api/users/reset-all-passwords", requireAppPermission("users.resetAllPasswords"), async (req, res) => {
  const session = loadAppSessionCookie(req) as { username?: string; role?: string } | null;
  // The confirmation is a neutral phrase so the reset password is never sent
  // from, typed into, or displayed by the client.
  const parsed = z.object({ confirmation: z.literal(BULK_RESET_CONFIRMATION) }).safeParse(req.body);
  if (!session || session.role !== "Master") return res.status(403).json({ message: "غير مصرح لك بتنفيذ هذا الإجراء" });
  if (!parsed.success) return res.status(400).json({ message: "قيمة التأكيد غير صحيحة" });
  try {
    const salt = randomToken(12);
    const tokenVersion = nextTokenVersion();
    const password_hash = passwordHash(BULK_RESET_PASSWORD, salt);
    let affectedUsers = 0;
    if (config.supabaseUrl && config.supabaseServiceKey) {
      const activeUsers = await supabaseRest<Array<{ id: string; username: string }>>("users_profile?is_active=eq.true&select=id,username");
      affectedUsers = activeUsers.length;
      await supabaseRest("users_profile?is_active=eq.true", {
        method: "PATCH",
        body: JSON.stringify({
          password_salt: salt,
          password_hash,
          must_change_password: false,
          token_version: tokenVersion,
        }),
      });
    }
    await query(
      `insert into users (email, role, username, full_name, password_salt, password_hash, must_change_password, token_version, is_active)
       select email, role, username, full_name, $1, $2, false, $3, true from users where is_active = true
       on conflict (email) do update set
         password_salt = excluded.password_salt,
         password_hash = excluded.password_hash,
         must_change_password = false,
         token_version = excluded.token_version,
         is_active = true`,
      [salt, password_hash, tokenVersion],
    );
    const localCount = await query<{ n: number }>("select count(*)::int as n from users where is_active = true");
    affectedUsers = Math.max(affectedUsers, localCount.rows[0]?.n ?? 0);
    await audit(null, "BULK_PASSWORD_RESET", "users_profile", undefined, undefined, {
      actingMaster: session.username,
      affectedUsers,
      at: new Date().toISOString(),
      ip: req.ip,
      userAgent: req.get("user-agent") || "",
    });
    res.clearCookie("zunion_app_session");
    return res.json({ ok: true, affectedUsers });
  } catch (error) {
    return res.status(500).json({ message: "تعذر إعادة تعيين كلمات المرور", details: error instanceof Error ? error.message : String(error) });
  }
});

app.patch("/api/users/:id/status", requireAppPermission("users.deactivate"), async (req, res) => {
  const id = param(req.params.id);
  const parsed = z.object({ status: z.enum(["active", "inactive"]) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "حالة المستخدم غير صحيحة" });
  try {
    const target = await loadTargetUser(id);
    if (isCurrentAccount(req, target)) throw guardedError("لا يمكنك إيقاف حسابك الحالي", 403);
    await assertMasterNotOrphaned(id, undefined, parsed.data.status === "active");
    await updateUserRecord(target, { is_active: parsed.data.status === "active" });
    await audit(null, parsed.data.status === "active" ? "USER_ACTIVATED" : "USER_DEACTIVATED", "users_profile", id, undefined, { ...parsed.data, by: actingUsername(req) }).catch(() => undefined);
    return res.json({ ok: true });
  } catch (error) {
    return sendUserRouteError(res, error, "تعذر تغيير حالة المستخدم");
  }
});

/** Route errors for the user admin API: intentional guard messages pass through, internals never leak. */
function sendUserRouteError(res: express.Response, error: unknown, fallbackMessage: string) {
  const status = typeof (error as { status?: unknown })?.status === "number" ? (error as { status: number }).status : 0;
  if (status && status < 500) return res.status(status).json({ message: error instanceof Error ? error.message : fallbackMessage });
  console.error("user admin route failed", error instanceof Error ? error.message : String(error));
  return res.status(status || 500).json({ message: fallbackMessage });
}

app.delete("/api/users/:id", requireAppPermission("users.delete"), async (req, res) => {
  const id = param(req.params.id);
  try {
    const target = await loadTargetUser(id);
    if (isCurrentAccount(req, target)) throw guardedError("لا يمكنك حذف حسابك الحالي", 403);
    // Fail closed: never delete the last active Master.
    await assertMasterNotOrphaned(id, undefined, false);
    await deleteUserRecord(target);
    await audit(null, "USER_DELETED", "users_profile", id, { username: target.username, role: target.role }, { by: actingUsername(req) }).catch(() => undefined);
    return res.json({ ok: true });
  } catch (error) {
    return sendUserRouteError(res, error, "تعذر حذف المستخدم، يرجى المحاولة مرة أخرى");
  }
});

app.get("/api/roles", requireAppPermission("roles.view"), async (_req,res) => {
 try {
  const roles = config.supabaseUrl && config.supabaseServiceKey ? await supabaseRest("roles?select=*&order=created_at.desc") : (await query("select * from roles order by created_at desc")).rows;
  res.json({roles});
 } catch { res.status(503).json({message:"تعذر تحميل الأدوار من مصدر الصلاحيات"}); }
});

app.post("/api/roles", requireAppPermission("roles.create"), async (req, res) => {
  const parsed = roleAdminSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "بيانات الدور غير صحيحة", issues: parsed.error.issues });
  try {
    const permissions = validatePermissions(parsed.data.permissions);
    const requestedName = parsed.data.name.trim();
    if (requestedName !== "Master" && permissions.includes("users.resetAllPasswords")) {
      return res.status(403).json({ message: "صلاحية إعادة تعيين كل كلمات المرور محمية لدور Master فقط" });
    }
    // A second role called "Master" could shadow the real one in role lookups.
    if (isReservedRoleName(requestedName)) {
      return res.status(409).json({ message: "اسم الدور Master محجوز ولا يمكن استخدامه لدور جديد" });
    }
    const rows = await supabaseRest("roles", { method: "POST", body: JSON.stringify([{ name: parsed.data.name.trim(), description: parsed.data.description, status: parsed.data.status, permissions, is_system_role: false }]) });
    await audit(null, "ROLE_CREATED", "roles", undefined, undefined, { name: parsed.data.name });
    return res.status(201).json({ role: rows });
  } catch (error) {
    return res.status(500).json({ message: "تعذر إنشاء الدور", details: error instanceof Error ? error.message : String(error) });
  }
});

app.patch("/api/roles/:id", requireAppPermission("roles.edit"), async (req, res) => {
  const id = param(req.params.id);
  const parsed = roleAdminSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "بيانات الدور غير صحيحة", issues: parsed.error.issues });
  try {
    const current = await loadRoleById(id);
    if (!current) throw guardedError("تعذر العثور على الدور", 404);

    const body: Record<string, unknown> = {};
    // A blank submitted name must never overwrite the stored one.
    if (parsed.data.name && parsed.data.name.trim()) body.name = parsed.data.name.trim();
    if (typeof parsed.data.description === "string") body.description = parsed.data.description;
    if (parsed.data.status) body.status = parsed.data.status;

    const nextPermissions = parsed.data.permissions ? validatePermissions(parsed.data.permissions) : null;

    // Master is decided from the STORED name, never from the incoming one, so
    // renaming the role cannot slip past the protections below.
    const rejection = roleUpdateRejection({
      currentName: current.name,
      nextName: parsed.data.name,
      status: parsed.data.status,
      permissions: nextPermissions ?? undefined,
    });
    if (rejection) throw guardedError(rejection, 403);
    if (nextPermissions) body.permissions = nextPermissions;

    await supabaseRest(`roles?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
    await audit(null, nextPermissions ? "ROLE_PERMISSIONS_CHANGED" : "ROLE_UPDATED", "roles", id, undefined, body);
    return res.json({ ok: true });
  } catch (error) {
    return sendRouteError(res, error, "تعذر تحديث الدور");
  }
});

app.delete("/api/roles/:id", requireAppPermission("roles.delete"), async (req, res) => {
  const id = param(req.params.id);
  try {
    await supabaseRest(`roles?id=eq.${encodeURIComponent(id)}&is_system_role=eq.false`, { method: "DELETE" });
    await audit(null, "ROLE_DELETED", "roles", id);
    return res.json({ ok: true });
  } catch (error) {
    const status = typeof (error as { status?: unknown })?.status === "number" ? (error as { status: number }).status : 409;
    const message = error instanceof Error && error.message ? error.message : "لا يمكن حذف دور مرتبط بمستخدمين";
    return res.status(status).json({ message, details: error instanceof Error ? error.message : String(error) });
  }
});

app.get("/api/orders", requireAuth, async (req, res) => {
  const { search = "", status = "", workStage = "", delivery_date = "", source_party = "", type = "", draft = "" } = req.query as Record<string, string>;
  const filters: string[] = [];
  const params: unknown[] = [];
  filters.push(orderScope(loadAppSessionCookie(req)));
  if (search) {
    params.push(`%${search}%`);
    filters.push(`(order_number ilike $${params.length} or customer_name_snapshot ilike $${params.length} or phone_snapshot ilike $${params.length})`);
  }
  if (status) {
    params.push(status);
    filters.push(`status = $${params.length}`);
  }
  if (workStage) {
    params.push(workStage);
    filters.push(`work_stage = $${params.length}`);
  }
  if (delivery_date) {
    params.push(delivery_date);
    filters.push(`delivery_date = $${params.length}`);
  }
  if (source_party) {
    params.push(source_party);
    filters.push(`source_party = $${params.length}`);
  }
  if (type) {
    params.push(type);
    filters.push(`type = $${params.length}`);
  }
  if (draft === "true" || draft === "false") {
    filters.push(`draft = ${draft === "true"}`);
  }
  const sqlWhere = filters.length ? `where ${filters.join(" and ")}` : "";
  const { rows } = await queryWithEditSummary((withEdits) =>
    `select o.*, ${CREATOR_NAME_SQL} as creator_name${withEdits ? `, ${ORDER_EDIT_SUMMARY_SELECT}` : ""}
     from orders o ${CREATOR_NAME_JOIN} ${withEdits ? ORDER_EDIT_SUMMARY_JOIN : ""} ${sqlWhere} order by created_at desc`, params);
  res.json({ orders: rows.map((row) => stripFinancial(row, req)) });
});

/**
 * Archive of finished orders. "Archived" is derived, never a separate flag:
 * an order belongs here exactly when it reached the completed stage
 * (`work_stage = 'completed'`, i.e. READY / CUSTOMER_MESSAGED / DELIVERED),
 * which is the same rule the rest of the app uses to call an order finished.
 * The date range filters the recorded `completed_at`, not `updated_at`.
 * Registered before `/api/orders/:id` so "archive" is not matched as an id.
 */
app.get("/api/orders/archive", requireAuth, async (req, res) => {
  const { order_number = "", customer = "", type = "", from = "", to = "" } = req.query as Record<string, string>;
  const filters: string[] = ["work_stage = 'completed'", "draft = false", orderScope(loadAppSessionCookie(req))];
  const params: unknown[] = [];
  if (order_number) {
    params.push(`%${order_number}%`);
    filters.push(`order_number ilike $${params.length}`);
  }
  if (customer) {
    params.push(`%${customer}%`);
    filters.push(`customer_name_snapshot ilike $${params.length}`);
  }
  if (type) {
    params.push(type);
    filters.push(`type = $${params.length}`);
  }
  if (from) {
    params.push(from);
    filters.push(`completed_at::date >= $${params.length}::date`);
  }
  if (to) {
    params.push(to);
    filters.push(`completed_at::date <= $${params.length}::date`);
  }
  const sqlWhere = filters.length ? `where ${filters.join(" and ")}` : "";
  const { rows } = await queryWithEditSummary((withEdits) =>
    `select o.*, ${CREATOR_NAME_SQL} as creator_name${withEdits ? `, ${ORDER_EDIT_SUMMARY_SELECT}` : ""}
     from orders o ${CREATOR_NAME_JOIN} ${withEdits ? ORDER_EDIT_SUMMARY_JOIN : ""} ${sqlWhere} order by o.completed_at desc, o.created_at desc`, params);
  res.json({ orders: rows.map((row) => stripFinancial(row, req)) });
});

app.post("/api/orders", requireAuth, requireRole("Master", "Helper", "Operator", "Supervisor"), async (req, res) => {
  const parsed = orderSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid order", issues: parsed.error.issues });
  const order = parsed.data;
  let inserted: { id: string; created: boolean; order_number: string };
  try {
    inserted = await tx(async (client) => {
      const customerId = await ensureCustomer(client, {
        name: order.customer_name_snapshot,
        code: order.customer_code_snapshot,
        phone: order.phone_snapshot,
        source_party: order.source_party,
        source_party_id: order.source_party_id,
        old_balance: order.old_account,
      }, { linkOnly: order.draft === true });
      if (customerId) await ensureCustomerAccount(customerId, client);
      const clientId = order.id ?? null;
      let orderPartyId = order.source_party_id ? String(order.source_party_id) : "";
      if (!orderPartyId) {
        const pn = (order.source_party ?? "").trim();
        if (pn) {
          const pid = await client.query<{ id: string }>("select id from parties where lower(btrim(name)) = lower($1) limit 1", [pn]);
          orderPartyId = pid.rows[0]?.id ?? "";
        }
      }
      let number = "";
      for (let attempt = 0; attempt < 5; attempt++) {
        number = await nextOrderNumber(client);
        try {
          const result = await client.query<{ id: string }>(
            `insert into orders (
              id, order_number, customer_id, source_party, source_party_id, customer_name_snapshot, customer_code_snapshot, phone_snapshot,
              delivery_date, type, product_id, product_name_snapshot, payment_method, custom_payment_method, materials_status, machine_name, worker_name, operation_methods, operation_attachments,
              quantity, price, paid, old_account, status, work_stage, notes, message_text, quality_notes,
              damaged_pieces, production_notes, finishing_notes, details, draft, created_by, updated_by, color, logo_name
            ) values (coalesce($1, gen_random_uuid()),$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37) on conflict (id) do nothing returning id`,
            [
              clientId, number, customerId, order.source_party, orderPartyId || null, order.customer_name_snapshot, order.customer_code_snapshot,
              order.phone_snapshot, order.delivery_date || null, order.type, order.productId ?? null, order.productName || order.type,
              order.paymentMethod, order.customPaymentMethod || null, order.materialsStatus ?? "", order.machineName ?? "",
              order.worker_name ?? "", JSON.stringify(order.operationMethods),
              JSON.stringify(order.operation_attachments ?? []),
              order.quantity, order.price, order.paid,
              order.old_account, order.status ?? "NEW", order.workStage ?? "new", order.notes, order.message_text, order.quality_notes, order.damaged_pieces,
              order.production_notes, order.finishing_notes, order.details, order.draft === true, req.user!.id, req.user!.id, order.color ?? null, order.logoName ?? null,
            ],
          );
          if (result.rows[0]) return { id: result.rows[0].id, created: true, order_number: number };
          break;
        } catch (error) {
          const code = (error as { code?: string })?.code;
          if (code === "23505" && attempt < 4) continue;
          throw error;
        }
      }
      if (!clientId) throw new Error("تعذر إنشاء الأوردر");
      const existing = await client.query<{ id: string; order_number: string }>("select id, order_number from orders where id = $1", [clientId]);
      if (!existing.rows[0]) throw new Error("تعذر إنشاء الأوردر");
      return { id: existing.rows[0].id, created: false, order_number: existing.rows[0].order_number };
    });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === "ZUNION_PARTY_MISMATCH") return res.status(400).json({ message: "الطرف المختار لا يطابق طرف العميل" });
    throw error;
  }
  await audit(req.user!, "ORDER_CREATED", "orders", inserted.id, undefined, { ...order, order_number: inserted.order_number });
  if (inserted.created) await tryNotify(async () => {
    const current = await loadOrder(inserted.id);
    if (current) {
      await orderChanged(null, current);
      await staffChanged({ ...current, worker_name: "", sewing_worker: "", printing_worker: "", operation_workers: [] }, current);
    }
  });
  res.status(inserted.created ? 201 : 200).json(inserted);
});

app.get("/api/orders/:id", requireAuth, async (req, res) => {
  const id = param(req.params.id);
  const order = await loadOrder(id);
  if (!order) return res.status(404).json({ message: "Order not found" });
  if (!await canReadOrderRecord(req, order)) return res.status(403).json({ message: "Forbidden" });
  const files = await query("select id, file_type, original_name, mime_type, size, created_at from order_files where order_id=$1 order by created_at desc", [id]);
  res.json({ order: stripFinancial(order, req), files: files.rows });
});

app.get("/api/orders/:id/qr", async (req, res) => {
  const id = param(req.params.id);
  const order = await loadOrder(id);
  if (!order) return res.status(404).send("Order not found");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.send(orderQrPage(order));
});

app.get("/api/orders/:id/details", requireAuth, async (req, res) => {
  const id = param(req.params.id);
  const order = await loadOrder(id);
  if (!order) return res.status(404).json({ message: "Order not found" });
  if (!await canReadOrderRecord(req, order)) return res.status(403).json({ message: "Forbidden" });
  const files = await query("select id, file_type, original_name, mime_type, size, created_at from order_files where order_id=$1 order by created_at desc", [id]);
  let customer = null;
  if (order.customer_id) {
    const c = await query("select * from customers where id=$1", [order.customer_id]);
    customer = c.rows[0] ?? null;
  }
  const activity = await query(
    "select id, user_email, user_role, action, old_value_json, new_value_json, created_at from audit_logs where entity_type='orders' and entity_id=$1 order by created_at desc",
    [id],
  );
  res.json({
    order: stripFinancial(order, req),
    customer: financialAllowed(req) ? customer : customer ? { id: customer.id, name: customer.name, code: customer.code, phone: customer.phone, source_party: customer.source_party } : null,
    files: files.rows,
    activity: financialAllowed(req) ? activity.rows : activity.rows.map(({old_value_json, new_value_json, ...entry}) => entry),
  });
});

app.put("/api/orders/:id", requireAuth, requireRole("Master", "Helper", "Operator", "Supervisor"), async (req, res) => {
  const id = param(req.params.id);
  const oldOrder = await loadOrder(id);
  if (!oldOrder) return res.status(404).json({ message: "Order not found" });
  const role = req.user!.role;
  if (role === "Worker" || role === "Finish") return res.status(403).json({ message: "Forbidden" });
  if (role === "Helper" && !["NEW", "SENT_TO_WORKER"].includes(oldOrder.status)) return res.status(403).json({ message: "Production already started" });
  const parsed = orderSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid order", issues: parsed.error.issues });
  const order = parsed.data;
  // A late autosave must never turn an order that was already submitted back into a draft.
  if (order.draft === true && oldOrder.draft !== true) return res.status(409).json({ message: "تم إرسال هذا الأوردر بالفعل ولا يمكن إعادته إلى مسودة" });
  let orderPartyId = order.source_party_id ? String(order.source_party_id) : "";
  if (!orderPartyId) {
    const pn = (order.source_party ?? "").trim();
    if (pn) {
      const pid = await query<{ id: string }>("select id from parties where lower(btrim(name)) = lower($1) limit 1", [pn]);
      orderPartyId = pid.rows[0]?.id ?? "";
    }
  }
  const next: Record<string, unknown> = {
    source_party: order.source_party,
    customer_name_snapshot: order.customer_name_snapshot,
    customer_code_snapshot: order.customer_code_snapshot,
    phone_snapshot: order.phone_snapshot,
    delivery_date: order.delivery_date || null,
    type: order.type,
    product_name_snapshot: order.productName || order.type,
    color: order.color ?? "",
    logo_name: order.logoName ?? oldOrder.logo_name ?? "",
    payment_method: order.paymentMethod,
    custom_payment_method: order.customPaymentMethod || null,
    materials_status: order.materialsStatus ?? oldOrder.materials_status ?? "",
    machine_name: order.machineName ?? "",
    worker_name: order.worker_name ?? "",
    operation_methods: JSON.stringify(order.operationMethods),
    operation_attachments: JSON.stringify(order.operation_attachments ?? []),
    quantity: order.quantity,
    price: order.price,
    paid: order.paid,
    old_account: order.old_account,
    status: order.status,
    work_stage: order.workStage ?? workStageFromStatus(order.status),
    notes: order.notes,
    message_text: order.message_text,
    quality_notes: order.quality_notes,
    damaged_pieces: order.damaged_pieces,
    production_notes: order.production_notes,
    finishing_notes: order.finishing_notes,
    details: order.details,
    draft: order.draft === true,
  };
  const changes = diffOrder(oldOrder, next);
  // An unchanged save is not an edit: nothing is written and the edit count stays the same.
  if (!changes.length) return res.json({ ok: true, changed: false });
  try {
    await tx(async (client) => {
      let linkedCustomerId: string | null = null;
      try {
        linkedCustomerId = await ensureCustomer(client, {
          name: order.customer_name_snapshot,
          code: order.customer_code_snapshot,
          phone: order.phone_snapshot,
          source_party: order.source_party,
          source_party_id: order.source_party_id,
          old_balance: order.old_account,
        }, { linkOnly: order.draft === true });
      } catch (error) {
        const code = (error as { code?: string })?.code;
        if (code === "ZUNION_PARTY_MISMATCH") {
          const err: Error & { zunionCode?: string } = new Error("الطرف المختار لا يطابق طرف العميل");
          err.zunionCode = "PARTY_MISMATCH";
          throw err;
        }
        throw error;
      }
      await client.query(
        `update orders set source_party=$1, source_party_id=$2, customer_name_snapshot=$3, customer_code_snapshot=$4, phone_snapshot=$5,
         delivery_date=$6, type=$7, product_id=$8, product_name_snapshot=$9, payment_method=$10, custom_payment_method=$11,
         materials_status=$12, machine_name=$13, worker_name=$14, operation_methods=$15, operation_attachments=$16, quantity=$17, price=$18, paid=$19, old_account=$20, status=$21, work_stage=$22, notes=$23,
         message_text=$24, quality_notes=$25, damaged_pieces=$26, production_notes=$27, finishing_notes=$28, details=$29, draft=$30, updated_by=$31, color=$32, logo_name=$33
         where id=$34`,
        [next.source_party, orderPartyId || null, next.customer_name_snapshot, next.customer_code_snapshot, next.phone_snapshot, next.delivery_date, next.type, order.productId ?? null, next.product_name_snapshot, next.payment_method, next.custom_payment_method, next.materials_status, next.machine_name, next.worker_name, next.operation_methods, next.operation_attachments, next.quantity, next.price, next.paid, next.old_account, next.status, next.work_stage, next.notes, next.message_text, next.quality_notes, next.damaged_pieces, next.production_notes, next.finishing_notes, next.details, next.draft, req.user!.id, next.color, next.logo_name, id],
      );
      // Only a draft follows the customer picked for it. A submitted order keeps its customer
      // so its account entries stay with the same customer.
      if (oldOrder.draft === true && linkedCustomerId && linkedCustomerId !== oldOrder.customer_id) {
        await ensureCustomerAccount(linkedCustomerId, client);
        await client.query("update orders set customer_id=$1 where id=$2", [linkedCustomerId, id]);
      }
      // A submitted order is charged in the account period it was submitted in, not the day its draft was started.
      if (oldOrder.draft === true && next.draft === false) await client.query("update orders set created_at=now() where id=$1", [id]);
      await recordOrderEdit(client, id, req.user!, changes);
    });
  } catch (error) {
    const err = error as { zunionCode?: string };
    if (err.zunionCode === "PARTY_MISMATCH") return res.status(400).json({ message: "الطرف المختار لا يطابق طرف العميل" });
    throw error;
  }
  await audit(req.user!, "ORDER_EDITED", "orders", id, oldOrder, { changes });
  await tryNotify(async () => { const current = await loadOrder(id); if (current) { await orderChanged(oldOrder, current); await staffChanged(oldOrder, current); } });
  res.json({ ok: true, changed: true, changes });
});

app.get("/api/orders/:id/history", requireAuth, async (req, res) => {
  const record = await loadOrder(param(req.params.id));
  if (!record) return res.status(404).json({ message: "Order not found" });
  if (!await canReadOrderRecord(req, record)) return res.status(403).json({ message: "Forbidden" });
  const history = await loadOrderHistory(param(req.params.id));
  if (!history) return res.status(404).json({ message: "Order not found" });
  if (!financialAllowed(req)) {
    const hidden = new Set(["price", "paid", "old_account"]);
    history.edits = history.edits.map((edit) => ({ ...edit, changes: (edit.changes || []).filter((change) => !hidden.has(change.field)) }));
  }
  res.json(history);
});

app.patch("/api/orders/:id/machine", requireAuth, requireRole("Master", "Helper", "Operator", "Supervisor", "Worker"), async (req, res) => {
  const id = param(req.params.id);
  const parsed = machineSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid machine", issues: parsed.error.issues });
  const oldOrder = await loadOrder(id);
  if (!oldOrder) return res.status(404).json({ message: "Order not found" });
  await query(`update orders set machine_name=$1, updated_by=$2 where id=$3`, [parsed.data.machine_name, req.user!.id, id]);
  await audit(req.user!, "MACHINE_SET", "orders", id, { machine_name: oldOrder.machine_name ?? "" }, parsed.data);
  res.json({ ok: true });
});

app.patch("/api/orders/:id/worker", requireAuth, requireRole("Master", "Helper", "Operator", "Supervisor", "Worker"), async (req, res) => {
  const id = param(req.params.id);
  const parsed = workerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid worker", issues: parsed.error.issues });
  const oldOrder = await loadOrder(id);
  if (!oldOrder) return res.status(404).json({ message: "Order not found" });
  const workerViolation = await assertWorkerDepartment(parsed.data.worker_name, "operation");
  if (workerViolation) return res.status(400).json({ message: workerViolation });
  await query(`update orders set worker_name=$1, updated_by=$2 where id=$3`, [parsed.data.worker_name, req.user!.id, id]);
  await audit(req.user!, "WORKER_ASSIGNED", "orders", id, { worker_name: oldOrder.worker_name ?? "" }, parsed.data);
  await tryNotify(async () => { const current = await loadOrder(id); if (current) await staffChanged(oldOrder, current); });
  res.json({ ok: true });
});

app.patch("/api/orders/:id/staff", requireAuth, requireRole("Master", "Helper", "Operator", "Supervisor", "Worker"), async (req, res) => {
  const id = param(req.params.id);
  const parsed = staffSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid staff", issues: parsed.error.issues });
  const oldOrder = await loadOrder(id);
  if (!oldOrder) return res.status(404).json({ message: "Order not found" });
  const oldStaff = { workers: parseJsonArray(oldOrder.operation_workers).map(String), supervisors: parseJsonArray(oldOrder.operation_supervisors).map(String) };
  for (const name of parsed.data.worker_names) {
    const violation = await assertWorkerDepartment(name, "operation");
    if (violation) return res.status(400).json({ message: violation });
  }
  await query(`update orders set operation_workers=$1, operation_supervisors=$2, updated_by=$3 where id=$4`, [JSON.stringify(parsed.data.worker_names), JSON.stringify(parsed.data.supervisor_names), req.user!.id, id]);
  await audit(req.user!, "STAFF_ASSIGNED", "orders", id, oldStaff, parsed.data);
  await tryNotify(async () => { const current = await loadOrder(id); if (current) await staffChanged(oldOrder, current); });
  res.json({ ok: true });
});

app.patch("/api/orders/:id/problem", requireAuth, requireRole("Master", "Helper", "Operator", "Supervisor", "Worker"), async (req, res) => {
  const id = param(req.params.id);
  const parsed = problemSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid problem", issues: parsed.error.issues });
  const oldOrder = await loadOrder(id);
  if (!oldOrder) return res.status(404).json({ message: "Order not found" });
  await query(`update orders set production_notes=$1, updated_by=$2 where id=$3`, [parsed.data.production_notes, req.user!.id, id]);
  await audit(req.user!, "PROBLEM_SET", "orders", id, { production_notes: oldOrder.production_notes ?? "" }, parsed.data);
  res.json({ ok: true });
});

app.patch("/api/orders/:id/sewing", requireAuth, requireRole("Master", "Helper", "Operator", "Supervisor", "Worker"), async (req, res) => {
  const id = param(req.params.id);
  const parsed = sewingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid sewing", issues: parsed.error.issues });
  const oldOrder = await loadOrder(id);
  if (!oldOrder) return res.status(404).json({ message: "Order not found" });
  const sewingViolation = await assertWorkerDepartment(parsed.data.sewing_worker ?? "", "sewing");
  if (sewingViolation) return res.status(400).json({ message: sewingViolation });
  await query(
    `update orders set sewing_worker=coalesce($1, sewing_worker), production_notes=coalesce($2, production_notes), sewing_status=coalesce($3, sewing_status), updated_by=$4 where id=$5`,
    [parsed.data.sewing_worker ?? null, parsed.data.production_notes ?? null, parsed.data.sewing_status ?? null, req.user!.id, id],
  );
  await audit(req.user!, "SEWING_UPDATED", "orders", id, { sewing_worker: oldOrder.sewing_worker ?? "", sewing_status: oldOrder.sewing_status ?? "" }, parsed.data);
  const saved = await loadOrder(id);
  if (saved) await tryNotify(() => staffChanged(oldOrder, saved));
  res.json({ order: saved ? stripFinancial(saved, req) : null });
});

app.patch("/api/orders/:id/printing", requireAuth, requireRole("Master", "Helper", "Operator", "Supervisor", "Worker"), async (req, res) => {
  const id = param(req.params.id);
  const parsed = printingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid printing", issues: parsed.error.issues });
  const oldOrder = await loadOrder(id);
  if (!oldOrder) return res.status(404).json({ message: "Order not found" });
  const printingViolation = await assertWorkerDepartment(parsed.data.printing_worker ?? "", "printing");
  if (printingViolation) return res.status(400).json({ message: printingViolation });
  await query(
    `update orders set printing_worker=coalesce($1, printing_worker), production_notes=coalesce($2, production_notes), printing_status=coalesce($3, printing_status), updated_by=$4 where id=$5`,
    [parsed.data.printing_worker ?? null, parsed.data.production_notes ?? null, parsed.data.printing_status ?? null, req.user!.id, id],
  );
  await audit(req.user!, "PRINTING_UPDATED", "orders", id, { printing_worker: oldOrder.printing_worker ?? "", printing_status: oldOrder.printing_status ?? "" }, parsed.data);
  const saved = await loadOrder(id);
  if (saved) await tryNotify(() => staffChanged(oldOrder, saved));
  res.json({ order: saved ? stripFinancial(saved, req) : null });
});

function requireProductionPermission(action: "operation.view" | "operation.update") {
 return (req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (!appSessionHasPermission(loadAppSessionCookie(req), action)) return res.status(403).json({message:"ليست لديك صلاحية التشغيل المطلوبة"});
  next();
 };
}
app.get("/api/production/:stage/queue", requireAuth, requireProductionPermission("operation.view"), async(req,res)=>{
 const stage=param(req.params.stage);
 if(stage!=="printing" && stage!=="sewing" && stage!=="embroidery") return res.sendStatus(400);
 const queue = await readProductionQueue(stage);
 res.json({...queue, orders:(await resolveOrderCreators(queue.orders)).map(order => stripFinancial(order, req))});
});
app.put("/api/production/:stage/queue", requireAuth, requireProductionPermission("operation.update"), async(req,res)=>{
 const stage=param(req.params.stage);
 if(stage!=="printing" && stage!=="sewing") return res.sendStatus(400);
 const parsed=z.object({ids:z.array(z.uuid()).max(10000),revision:z.number().int().nonnegative()}).safeParse(req.body);
 if(!parsed.success) return res.sendStatus(400);
 const saved=await saveProductionQueue(stage,parsed.data.ids,parsed.data.revision,req.user!);
 if(!saved) return res.status(409).json({message:"تغير الطابور بواسطة مستخدم آخر. أعد التحميل ثم رتب من جديد."});
 const queue = await readProductionQueue(stage);
 res.json({...queue, orders:(await resolveOrderCreators(queue.orders)).map(order => stripFinancial(order, req))});
});
app.get("/api/production/:stage/archive", requireAuth, requireProductionPermission("operation.view"), async(req,res)=>{
 const stage=param(req.params.stage);
 if(!["embroidery","printing","sewing"].includes(stage)) return res.sendStatus(400);
 const {rows}=await query(`
    select order_id,stage,completed_at,worker_name,priority,snapshot from production_stage_completions where stage=$1
    union all
    select o.id,$1::text,null::timestamptz,
      case $1 when 'embroidery' then o.worker_name when 'printing' then o.printing_worker else o.sewing_worker end,
      null::integer,jsonb_build_object('order_number',o.order_number,'customer_name_snapshot',o.customer_name_snapshot,
      'source_party',o.source_party,'type',o.type,'color',o.color,'quantity',o.quantity,'delivery_date',o.delivery_date,
      'logo',coalesce(nullif(o.logo_name,''),(select string_agg(i.logo_place,'، ') from order_items i where i.order_id=o.id)))
    from orders o where not o.draft and o.work_stage in ('finishing','completed')
      and (($1='printing' and o.printing_status='done') or ($1='sewing' and o.sewing_status='done')
        or ($1='embroidery' and o.type in (${sqlTypeList(EMBROIDERY_TYPES)}) and exists(select 1 from audit_logs a where a.entity_id=o.id
          and a.entity_type='orders' and a.new_value_json->>'status'='WORKER_DONE')))
      and not exists(select 1 from production_stage_completions c where c.order_id=o.id and c.stage=$1)
    order by completed_at desc nulls last`,[stage]);
 res.json({completions:await resolveArchivedCreators(rows)});
});
app.patch("/api/orders/:id/complete-production", requireAuth, requireProductionPermission("operation.update"), requireRole("Master", "Helper", "Operator", "Supervisor", "Worker"), async (req, res) => {
  const id = param(req.params.id);
  const stage = req.body?.stage;
  if (stage !== "embroidery" && stage !== "sewing" && stage !== "printing") return res.status(400).json({ message: "مرحلة التشغيل غير صحيحة" });
  const result = await completeProductionOrder(id, stage, req.user!.id);
  if (result.outcome === "missing") return res.status(404).json({ message: "الأوردر غير موجود" });
  if (result.outcome === "wrong-type") return res.status(400).json({ message: "الأوردر لا ينتمي إلى هذه المرحلة" });
  if (result.outcome === "draft") return res.status(409).json({ message: "لا يمكن إنهاء أوردر محفوظ مؤقتاً" });
  if (result.outcome === "ineligible") return res.status(409).json({ message: "هذا الأوردر لم يعد متاحاً في هذه المرحلة" });
  if (result.outcome === "already-transferred") return res.json({ ok: true, alreadyTransferred: true, order: stripFinancial(result.current, req) });
  await tryNotify(() => orderChanged(result.previous, result.current));
  res.json({ ok: true, order: stripFinancial(result.current, req) });
});

// What is coming to التشطيب: only the columns that page shows, no prices or phones.
app.get("/api/finishing/upcoming", requireAuth, requireAppPermission("finishing.view"), async (_req, res) => {
  const { rows } = await query(
    `select o.id, o.order_number, o.delivery_date, o.customer_name_snapshot, o.source_party, o.type, o.color, o.logo_name, o.quantity,
       ${CREATOR_NAME_SQL} as creator_name
     from orders o ${CREATOR_NAME_JOIN} where ${AWAITING_FINISHING_SQL} order by o.delivery_date, o.created_at`,
  );
  res.json({ orders: rows });
});

app.get("/api/orders/:id/tracking-link", requireAuth, requireAppPermission("orders.view"), async (req, res) => {
  res.set("Cache-Control", "no-store");
  const order = await loadOrder(param(req.params.id));
  if (!order || order.draft) return res.status(404).json({ message: "الأوردر غير موجود" });
  res.json({ path: "/track", whatsapp: whatsappNumber(order.phone_snapshot), customerCode: String(order.customer_code_snapshot ?? "") });
});

// Public by design: one status page for every customer. It answers only "ready
// or not" for an order number or a customer number.
const trackingRate = new Map<string, number[]>();
const trackingHeaders = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const trackingTooMany = (req: express.Request) =>
  rateLimited(String(req.headers["x-forwarded-for"] ?? req.ip ?? "").split(",")[0].trim(), trackingRate, 40);
const trackingBusy = () => trackingPage(undefined, [], "محاولات كثيرة، حاول مرة أخرى بعد قليل");
// The WhatsApp message links here with ?order=, so the customer sees the status at once.
app.get("/api/track", async (req, res) => {
  res.set(trackingHeaders).type("html");
  const term = searchTerm(typeof req.query.order === "string" ? req.query.order : "");
  if (!term) return res.send(trackingPage());
  if (trackingTooMany(req)) return res.status(429).send(trackingBusy());
  const search = { kind: "order" as const, term };
  res.send(trackingPage(search, await findTrackedOrders(query, search)));
});
// Per-order links sent earlier lead to the shared page.
app.get("/api/track/:old", (_req, res) => res.redirect(302, "/track"));
app.post("/api/track", express.urlencoded({ extended: false, limit: "2kb" }), async (req, res) => {
  res.set(trackingHeaders);
  // Slows down anyone trying numbers one after another.
  if (trackingTooMany(req)) return res.status(429).type("html").send(trackingBusy());
  const kind = req.body?.order !== undefined ? "order" as const : "customer" as const;
  const search = { kind, term: searchTerm(req.body?.[kind]) };
  res.type("html").send(trackingPage(search, await findTrackedOrders(query, search)));
});

app.patch("/api/orders/:id/finishing", requireAuth, requireRole("Master", "Helper", "Operator", "Supervisor", "Worker", "Finishing", "Finish"), async (req, res) => {
  const id = param(req.params.id);
  const parsed = finishingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid finishing", issues: parsed.error.issues });
  const oldOrder = await loadOrder(id);
  if (!oldOrder) return res.status(404).json({ message: "Order not found" });
  if (["new", "operation"].includes(String(oldOrder.work_stage))) return res.status(409).json({ message: "الأوردر ما زال قيد التنفيذ في التشغيل ولا يمكن تعديله قبل إنهائه" });
  const finishingViolation = await assertWorkerDepartment(parsed.data.finishing_worker ?? "", "finishing");
  if (finishingViolation) return res.status(400).json({ message: finishingViolation });
  await query(
    `update orders set finishing_worker=coalesce($1, finishing_worker), finishing_notes=coalesce($2, finishing_notes), finishing_status=coalesce($3, finishing_status), work_stage=coalesce($4, work_stage), status=coalesce($5, status), updated_by=$6 where id=$7`,
    [parsed.data.finishing_worker ?? null, parsed.data.finishing_notes ?? null, parsed.data.finishing_status ?? null, parsed.data.work_stage ?? null, parsed.data.status ?? null, req.user!.id, id],
  );
  await audit(req.user!, "FINISHING_UPDATED", "orders", id, { finishing_worker: oldOrder.finishing_worker ?? "", finishing_status: oldOrder.finishing_status ?? "" }, parsed.data);
  const saved = await loadOrder(id);
  if (saved) await tryNotify(() => orderChanged(oldOrder, saved));
  res.json({ order: saved ? stripFinancial(saved, req) : null });
});


async function assertWorkerDepartment(name: string, department: string): Promise<string | null> {
  const trimmed = String(name ?? "").trim();
  if (!trimmed) return null;
  const { rows } = await query<{ active: boolean; department: string }>(`select active, department from workers where lower(name) = lower($1)`, [trimmed]);
  const worker = rows[0];
  if (!worker) return null;
  if (!worker.active) return null;
  if (!worker.department) return null;
  if (worker.department !== department) {
    const label = WORKER_DEPARTMENT_LABELS[worker.department] ?? worker.department;
    return `هذا العامل مسجّل في قسم ${label} ولا يمكن استخدامه في هذا القسم`;
  }
  return null;
}

app.get("/api/workers", requireAuth, async (req, res) => {
  try {
    const department = typeof req.query.department === "string" ? req.query.department.trim() : "";
    if (department && !WORKER_DEPARTMENTS.has(department)) {
      return res.status(400).json({ message: "قسم غير معروف" });
    }
    const { rows } = department
      ? await query(`select id, name, active, department, card_id, phone, payment_method, created_at from workers where (department = $1 or department = '') order by name asc`, [department])
      : await query(`select id, name, active, department, card_id, phone, payment_method, created_at from workers order by name asc`);
    res.json({ workers: rows });
  } catch (error) {
    res.status(500).json({ message: "Failed to load workers", details: error instanceof Error ? error.message : String(error) });
  }
});

app.post("/api/workers", requireAuth, requireRole("Master"), async (req, res) => {
  const parsed = workerCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "بيانات العامل غير صالحة", issues: parsed.error.issues });
  const { name, department, card_id, phone, payment_method } = parsed.data;
  if (department && !WORKER_DEPARTMENTS.has(department)) return res.status(400).json({ message: "قسم غير معروف" });
  const existing = await query<{ id: string; active: boolean }>(`select id, active from workers where lower(name) = lower($1)`, [name]);
  if (existing.rows[0]) {
    if (existing.rows[0].active) return res.status(409).json({ message: "هذا العامل موجود مسبقًا" });
    const { rows } = await query(
      `update workers set active = true, department = $1, card_id = $2, phone = $3, payment_method = $4, updated_by = $5 where id = $6 returning id, name, active, department, card_id, phone, payment_method, created_at`,
      [department, card_id, phone, payment_method, req.user!.id, existing.rows[0].id],
    );
    await audit(req.user!, "WORKER_REACTIVATED", "workers", existing.rows[0].id, { active: false }, rows[0]);
    return res.json({ worker: rows[0] });
  }
  const { rows } = await query(
    `insert into workers (name, department, card_id, phone, payment_method, active, created_by, updated_by) values ($1, $2, $3, $4, $5, true, $6, $6) returning id, name, active, department, card_id, phone, payment_method, created_at`,
    [name, department, card_id, phone, payment_method, req.user!.id],
  );
  await audit(req.user!, "WORKER_CREATED", "workers", rows[0].id, undefined, rows[0]);
  res.json({ worker: rows[0] });
});

app.patch("/api/workers/:id", requireAuth, requireRole("Master"), async (req, res) => {
  const id = param(req.params.id);
  const parsed = workerUpdateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "بيانات العامل غير صالحة", issues: parsed.error.issues });
  const payload = parsed.data;
  if (payload.department !== undefined && payload.department !== "" && !WORKER_DEPARTMENTS.has(payload.department)) {
    return res.status(400).json({ message: "قسم غير معروف" });
  }
  const current = await query<{ name: string; active: boolean }>(`select * from workers where id = $1`, [id]);
  if (!current.rows[0]) return res.status(404).json({ message: "Worker not found" });
  const name = payload.name ?? current.rows[0].name;
  if (String(name).toLowerCase() !== current.rows[0].name.toLowerCase()) {
    const duplicate = await query(`select id from workers where lower(name) = lower($1) and id <> $2`, [name, id]);
    if (duplicate.rows[0]) return res.status(409).json({ message: "هذا العامل موجود مسبقًا" });
  }
  const { rows } = await query(
    `update workers set name = $1, department = coalesce($2, department), card_id = coalesce($3, card_id), phone = coalesce($4, phone), active = coalesce($5, active), payment_method = case when $6::boolean then $7::text else payment_method end, updated_by = $8 where id = $9 returning id, name, active, department, card_id, phone, payment_method, created_at`,
    [name, payload.department ?? null, payload.card_id ?? null, payload.phone ?? null, payload.active ?? null, payload.payment_method !== undefined, payload.payment_method ?? null, req.user!.id, id],
  );
  await audit(req.user!, "WORKER_UPDATED", "workers", id, current.rows[0], rows[0]);
  res.json({ worker: rows[0] });
});

app.delete("/api/workers/:id", requireAuth, requireRole("Master"), async (req, res) => {
  const id = param(req.params.id);
  const found = await query<{ id: string; name: string; active: boolean }>(`select id, name, active from workers where id = $1`, [id]);
  if (!found.rows[0]) return res.status(404).json({ message: "Worker not found" });
  const {rows}=await query("update workers set active=false,updated_by=$1 where id=$2 returning *",[req.user!.id,id]);
  await audit(req.user!,"WORKER_DEACTIVATED","workers",id,found.rows[0],rows[0]);
  res.json({worker:rows[0],deactivated:true});
});

// ---------------------------------------------------------------------------
// الحضور والانصراف — attendance import from the fingerprint-machine export.
// ---------------------------------------------------------------------------

const ATTENDANCE_ROLES = ["Master", "Helper", "Operator", "Supervisor"] as const;

/** Per-employee worked days + hours, derived from punches (optionally one month). */
async function attendanceTotals(month?: string) {
  const params: unknown[] = [];
  let monthFilter = "";
  if (month) { params.push(month); monthFilter = `where p.work_month = $1`; }
  const { rows } = await query(
    `select e.id, e.code, e.name, e.active, e.first_seen, e.pay_method, e.pay_rate,
            coalesce(t.worked_days, 0) as worked_days,
            coalesce(round(t.worked_hours::numeric, 2), 0) as worked_hours,
            t.first_day, t.last_day
     from attendance_employees e
     left join (
       select per_day.employee_id,
              count(*) as worked_days,
              sum(per_day.hours) as worked_hours,
              min(per_day.work_date) as first_day,
              max(per_day.work_date) as last_day
       from (
         select p.employee_id, p.work_date,
                extract(epoch from (max(p.punched_at) - min(p.punched_at))) / 3600.0 as hours
         from attendance_punches p
         ${monthFilter}
         group by p.employee_id, p.work_date
       ) per_day
       group by per_day.employee_id
     ) t on t.employee_id = e.id
     order by e.code is null, e.code, e.name`,
    params,
  );
  return rows;
}

app.post("/api/attendance/preview", requireAuth, requireRole(...ATTENDANCE_ROLES), async (req, res) => {
  const parsed = attendanceImportSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid attendance data", issues: parsed.error.issues });
  const existing = (await query<ExistingEmployee>("select id, code, name, normalized_name from attendance_employees")).rows;
  res.json(analyzeImport(parsed.data.rows, existing));
});

app.post("/api/attendance/import", requireAuth, requireRole(...ATTENDANCE_ROLES), async (req, res) => {
  const parsed = attendanceImportSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid attendance data", issues: parsed.error.issues });
  const summary = await tx((client) => applyImport(client, parsed.data.rows));
  await audit(req.user!, "ATTENDANCE_IMPORTED", "attendance", undefined, undefined, {
    createdEmployees: summary.createdEmployees,
    insertedPunches: summary.insertedPunches,
    duplicatePunches: summary.duplicatePunches,
    months: summary.months,
  });
  const unset = appSessionHasPermission(loadAppSessionCookie(req), "salaries.view")
    ? Number((await query("select count(*) as n from attendance_employees where pay_method is null or pay_rate is null")).rows[0].n)
    : undefined;
  res.json({ ...summary, unsetPayEmployees: unset });
});

app.get("/api/attendance/employees", requireAuth, async (req, res) => {
  const month = typeof req.query.month === "string" && /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : undefined;
  const totals = await attendanceTotals(month);
  const canSeePay = appSessionHasPermission(loadAppSessionCookie(req), "salaries.view");
  if (!canSeePay) for (const t of totals) { delete (t as Record<string, unknown>).pay_method; delete (t as Record<string, unknown>).pay_rate; }
  const monthsResult = await query<{ work_month: string }>(
    "select distinct work_month from attendance_punches where work_month <> '' order by work_month desc",
  );
  res.json({ employees: totals, months: monthsResult.rows.map((r) => r.work_month), month: month ?? null });
});

// المرتبات: pay method/rate and payroll are salary data → salaries.view only.
const requireSalaries = requireAppPermission("salaries.view", "ليست لديك صلاحية عرض المرتبات");

app.post("/api/attendance/employees", requireAuth, requireRole(...ATTENDANCE_ROLES), requireSalaries, async (req, res) => {
  const parsed = attendanceEmployeeCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "اختر طريقة الحساب وأدخل السعر", issues: parsed.error.issues });
  const { name, code, payMethod, payRate } = parsed.data;
  try {
    const { rows } = await query(
      `insert into attendance_employees (code, name, normalized_name, pay_method, pay_rate)
       values ($1,$2,$3,$4,$5) returning id, code, name, pay_method, pay_rate`,
      [code || null, name, normalizeName(name), payMethod, payRate],
    );
    await audit(req.user!, "ATTENDANCE_EMPLOYEE_CREATED", "attendance_employees", rows[0].id, undefined, { name, payMethod });
    res.status(201).json({ employee: rows[0] });
  } catch (error) {
    if ((error as { code?: string }).code === "23505") return res.status(409).json({ message: "كود البصمة مستخدم لموظف آخر" });
    throw error;
  }
});

app.patch("/api/attendance/employees/:id/pay", requireAuth, requireRole(...ATTENDANCE_ROLES), requireSalaries, async (req, res) => {
  const id = param(req.params.id);
  if (!z.string().uuid().safeParse(id).success) return res.status(400).json({ message: "Invalid employee" });
  const parsed = attendancePaySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "اختر طريقة الحساب وأدخل السعر", issues: parsed.error.issues });
  const before = (await query("select pay_method, pay_rate from attendance_employees where id=$1", [id])).rows[0];
  if (!before) return res.status(404).json({ message: "Employee not found" });
  const { rows } = await query(
    "update attendance_employees set pay_method=$2, pay_rate=$3, updated_at=now() where id=$1 returning id, pay_method, pay_rate",
    [id, parsed.data.payMethod, parsed.data.payRate],
  );
  await audit(req.user!, "ATTENDANCE_PAY_UPDATED", "attendance_employees", id, before, rows[0]);
  res.json({ employee: rows[0] });
});

async function monthPayroll(month: string) {
  const { rows } = await query<{ id: string; code: string | null; name: string; pay_method: PayMethod | null; pay_rate: string | null; worked_days: string; worked_hours: string; incomplete_days: string }>(
    `select e.id, e.code, e.name, e.pay_method, e.pay_rate,
            count(*) as worked_days,
            coalesce(sum(d.hours),0) as worked_hours,
            count(*) filter (where d.punches < 2) as incomplete_days
     from attendance_employees e
     join (
       select p.employee_id, p.work_date, count(*) as punches,
              case when count(*) < 2 then 0
                   else extract(epoch from (max(p.punched_at) - min(p.punched_at))) / 3600.0 end as hours
       from attendance_punches p
       where p.work_month = $1
       group by p.employee_id, p.work_date
     ) d on d.employee_id = e.id
     group by e.id, e.code, e.name, e.pay_method, e.pay_rate
     order by e.code is null, e.code, e.name`,
    [month],
  );
  return rows.map((r) => {
    const days = Number(r.worked_days);
    const hours = Math.round(Number(r.worked_hours) * 100) / 100;
    const rate = r.pay_rate === null ? null : Number(r.pay_rate);
    const amount = computePay(r.pay_method, rate, days, hours);
    return { id: r.id, code: r.code, name: r.name, payMethod: r.pay_method, payRate: rate, days, hours, incompleteDays: Number(r.incomplete_days), amount };
  });
}

app.get("/api/attendance/payroll", requireAuth, requireSalaries, async (req, res) => {
  const month = typeof req.query.month === "string" && /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : "";
  if (!month) return res.status(400).json({ message: "اختر الشهر" });
  const employees = await monthPayroll(month);
  const total = employees.reduce((sum, row) => sum + (row.amount ?? 0), 0);
  const unsetCount = employees.filter((row) => row.amount === null).length;
  res.json({ month, employees, total: Math.round(total * 100) / 100, unsetCount });
});

app.patch("/api/orders/:id/status", requireAuth, async (req, res) => {
  const id = param(req.params.id);
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid status", issues: parsed.error.issues });
  const oldOrder = await loadOrder(id);
  if (!oldOrder) return res.status(404).json({ message: "Order not found" });
  const role = req.user!.role;
  const allowed =
    role === "Master" ||
    (role === "Helper" && ["SENT_TO_WORKER", "CUSTOMER_MESSAGED"].includes(parsed.data.status)) ||
    (["Worker", "Operator", "Supervisor"].includes(role) && appSessionHasPermission(loadAppSessionCookie(req), "operation.update") && ["WORKER_STARTED", "WORKER_DONE"].includes(parsed.data.status)) ||
    (role === "Finish" && ["FINISH_STARTED", "FINISH_DONE", "READY"].includes(parsed.data.status));
  if (!allowed) return res.status(403).json({ message: "Forbidden status transition" });
  if (parsed.data.status === "WORKER_DONE") {
    if (!appSessionHasPermission(loadAppSessionCookie(req), "operation.update")) return res.sendStatus(403);
    const stage = isPrintingType(oldOrder.type) ? "printing" : isSewingType(oldOrder.type) ? "sewing" : "embroidery";
    const result = await completeProductionOrder(id, stage, req.user!.id);
    if (result.outcome !== "transferred" && result.outcome !== "already-transferred") return res.status(409).json({message:"الأوردر غير مؤهل لإنهاء المرحلة"});
    if (result.outcome === "transferred") await tryNotify(() => orderChanged(result.previous, result.current));
    return res.json({ok:true});
  }
  await query(
    `update orders set status=$1, work_stage=$2, production_notes=coalesce($3, production_notes), finishing_notes=coalesce($4, finishing_notes),
     damaged_pieces=coalesce($5, damaged_pieces), updated_by=$6 where id=$7`,
    [parsed.data.status, parsed.data.workStage ?? workStageFromStatus(parsed.data.status), parsed.data.production_notes ?? null, parsed.data.finishing_notes ?? null, parsed.data.damaged_pieces ?? null, req.user!.id, id],
  );
  await audit(req.user!, "STATUS_CHANGED", "orders", id, { status: oldOrder.status }, parsed.data);
  await tryNotify(async () => { const current = await loadOrder(id); if (current) await orderChanged(oldOrder, current); });
  res.json({ ok: true });
});

app.get("/api/machine-assignments", requireAuth, requireProductionPermission("operation.view"), requireRole("Master", "Helper", "Operator", "Supervisor", "Worker", "Finishing", "Finish"), async (req, res) => {
  const snapshot = await machineDistributionSnapshot();
  res.json({...snapshot, orders:(await resolveOrderCreators(snapshot.orders)).map(order=>stripFinancial(order, req))});
});

app.post("/api/machine-assignments", requireAuth, requireProductionPermission("operation.update"), requireRole("Master", "Helper", "Operator", "Supervisor", "Worker"), async (req, res) => {
  const parsed = machineAssignmentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid machine assignment", issues: parsed.error.issues });
  const targetMachine = await findMachineByName(parsed.data.machine_name);
  if (!targetMachine) return res.status(400).json({message:"هذه المكنة غير مسجلة"});
  if (!targetMachine.active) return res.status(400).json({message:"هذه المكنة معطّلة ولا يمكن التوزيع عليها"});
  const order = await loadOrder(parsed.data.order_id);
  if (!order) return res.status(404).json({ message: "الأوردر غير موجود" });
  try {
    const assignment = await appendMachineAssignment(parsed.data.order_id, targetMachine.name, req.user!.id, parsed.data.position);
    await audit(req.user!, "MACHINE_ASSIGNED", "machine_assignments", assignment.id, undefined, { order_id: assignment.order_id, machine_name: assignment.machine_name, position: assignment.position });
    res.status(201).json({ assignment });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === "ZUNION_SLOT_OCCUPIED") return res.status(409).json({message:(error as Error).message});
    if (code === "ZUNION_BAD_POSITION") return res.status(400).json({message:(error as Error).message});
    if (code === "23505" || code === "ZUNION_ASSIGNED") return res.status(409).json({ message: "هذا الأوردر مخصص لمكنة بالفعل" });
    throw error;
  }
});

app.patch("/api/machine-assignments/reorder", requireAuth, requireProductionPermission("operation.update"), requireRole("Master", "Helper", "Operator", "Supervisor", "Worker"), async (req, res) => {
  const parsed = machineReorderSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid reorder", issues: parsed.error.issues });
  try {
    const count = await reorderMachineAssignments(parsed.data.machine_name, parsed.data.ids);
    await audit(req.user!, "MACHINE_REORDERED", "machine_assignments", undefined, undefined, { machine_name: parsed.data.machine_name, ids: parsed.data.ids });
    res.json({ ok: true, count });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === "ZUNION_BAD_REORDER") return res.status(400).json({ message: (error as Error).message });
    throw error;
  }
});

app.patch("/api/machine-assignments/:id", requireAuth, requireProductionPermission("operation.update"), requireRole("Master", "Helper", "Operator", "Supervisor", "Worker"), async (req, res) => {
  const id = param(req.params.id);
  const parsed = machineMoveSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid machine move", issues: parsed.error.issues });
  const machineIssue = await assertMachineActive(parsed.data.machine_name);
  if (machineIssue) return res.status(400).json({ message: machineIssue });
  const oldAssignment = await loadMachineAssignment(id);
  if (!oldAssignment) return res.status(404).json({ message: "Assignment not found" });
  const assignment = await moveMachineAssignment(id, parsed.data.machine_name, req.user!.id);
  await audit(req.user!, "MACHINE_MOVED", "machine_assignments", id, { machine_name: oldAssignment.machine_name }, { machine_name: assignment!.machine_name, position: assignment!.position });
  res.json({ assignment });
});

app.delete("/api/machine-assignments/:id", requireAuth, requireProductionPermission("operation.update"), requireRole("Master", "Helper", "Operator", "Supervisor", "Worker"), async (req, res) => {
  const id = param(req.params.id);
  const removed = await removeMachineAssignment(id);
  if (!removed) return res.status(404).json({ message: "Assignment not found" });
  await audit(req.user!, "MACHINE_REMOVED", "machine_assignments", id, { machine_name: removed.machine_name, position: removed.position }, undefined);
  res.json({ ok: true });
});

async function assertMachineActive(machineName: string): Promise<string | null> {
  const machine = await findMachineByName(machineName);
  if (!machine) return "هذه المكنة غير مسجلة";
  if (!machine.active) return "هذه المكنة معطّلة ولا يمكن التوزيع عليها";
  return null;
}

app.get("/api/machines", requireAuth, async (req, res) => {
  const session = loadAppSessionCookie(req);
  if (!( ["settings.view", "operation.view", "finishing.view", "orders.view"] as PermissionKey[]).some(key => appSessionHasPermission(session,key))) return res.status(403).json({message:"ليست لديك صلاحية عرض الماكينات"});
  try {
    const machines = await listMachines();
    res.json({ machines });
  } catch (error) {
    res.status(500).json({ message: "Failed to load machines", details: error instanceof Error ? error.message : String(error) });
  }
});

app.post("/api/machines", requireAuth, requireAppPermission("settings.view"), requireAppPermission("machines.create"), async (req, res) => {
  const parsed = machineCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "اسم المكنة مطلوب", issues: parsed.error.issues });
  try {
    const machine = await createMachineConfiguration(parsed.data, req.user!.id);
    const reactivated = false;
    await audit(req.user!, reactivated ? "MACHINE_REACTIVATED" : "MACHINE_CREATED", "machines", machine.id, reactivated ? { active: false } : undefined, machine);
    res.status(reactivated ? 200 : 201).json({ machine, reactivated });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === "ZUNION_MACHINE_EXISTS") return res.status(409).json({ message: (error as Error).message });
    throw error;
  }
});

app.patch("/api/machines/:id", requireAuth, requireAppPermission("settings.view"), requireAppPermission("machines.edit"), async (req,res) => {
 const parsed=machineUpdateSchema.safeParse(req.body);
 if(!parsed.success)return res.status(400).json({message:"بيانات الماكينة غير صالحة",issues:parsed.error.issues});
 const id=param(req.params.id);
 try {
  const current=await loadMachine(id);
  const machine=await updateMachineConfiguration(id,parsed.data,req.user!.id);
  if(!machine)return res.status(404).json({message:"الماكينة غير موجودة"});
  await audit(req.user!,"MACHINE_UPDATED","machines",id,current,machine);
  res.json({machine});
 }catch(error){
  const code=(error as {code?:string})?.code;
  if(code==="ZUNION_MACHINE_EXISTS"||code==="ZUNION_MACHINE_QUEUED")return res.status(409).json({message:(error as Error).message});
  throw error;
 }
});

app.delete("/api/machines/:id", requireAuth, requireAppPermission("settings.view"), requireAppPermission("machines.edit"), async (req, res) => {
  const id = param(req.params.id);
  try {
    const result = await removeMachine(id, req.user!.id);
    if (!result) return res.status(404).json({ message: "Machine not found" });
    if ("deactivated" in result) {
      await audit(req.user!, "MACHINE_DEACTIVATED", "machines", id, { active: true }, result.machine);
      return res.json({ machine: result.machine, deactivated: true });
    }
    await audit(req.user!, "MACHINE_DELETED", "machines", id, result.machine, undefined);
    res.json({ machine: result.machine, deleted: true });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === "ZUNION_MACHINE_QUEUED") return res.status(409).json({ message: (error as Error).message });
    throw error;
  }
});

app.get("/api/parties", requireAuth, async (_req, res) => {
  try {
    const { rows } = await query("select * from parties order by position asc, created_at asc");
    res.json({ parties: rows });
  } catch (error) {
    res.status(500).json({ message: "Failed to load parties", details: error instanceof Error ? error.message : String(error) });
  }
});

app.post("/api/parties", requireAuth, requireRole("Master"), async (req, res) => {
  const parsed = partyCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues.find((issue) => issue.code === "custom")?.message ?? "اسم الطرف مطلوب", issues: parsed.error.issues });
  const name = parsed.data.name.trim();
  const duplicate = await query<{ id: string }>("select id from parties where lower(btrim(name)) = lower($1) limit 1", [name]);
  if (duplicate.rows.length) return res.status(409).json({ message: "هذا الطرف موجود بالفعل" });
  const { rows } = await query(
    `insert into parties (name, position, active, created_by)
     values ($1, coalesce((select max(position) from parties), 0) + 1, true, $2)
     returning *`,
    [name, req.user!.id],
  );
  await audit(req.user!, "PARTY_CREATED", "parties", rows[0].id, undefined, rows[0]);
  res.status(201).json({ party: rows[0] });
});

app.patch("/api/parties/:id", requireAuth, requireRole("Master"), async (req, res) => {
  const id = param(req.params.id);
  const parsed = partyUpdateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues.find((issue) => issue.code === "custom")?.message ?? "بيانات الطرف غير صالحة", issues: parsed.error.issues });
  const current = (await query<{ id: string; name: string; active: boolean }>("select * from parties where id=$1", [id])).rows[0];
  if (!current) return res.status(404).json({ message: "Party not found" });
  const currentName = String(current.name).trim();
  if (parsed.data.name !== undefined) {
    const nextName = parsed.data.name.trim();
    if (nextName.toLowerCase() !== currentName.toLowerCase()) {
      const duplicate = await query<{ id: string }>("select id from parties where lower(btrim(name)) = lower($1) and id <> $2 limit 1", [nextName, id]);
      if (duplicate.rows.length) return res.status(409).json({ message: "هذا الطرف موجود بالفعل" });
      // Renames cascade onto linked orders/customers so the displayed name
      // updates everywhere without breaking existing records.
      await tx(async (client) => {
        await client.query("update orders set source_party=$1, source_party_id=$3 where lower(btrim(source_party)) = lower($2)", [nextName, currentName, id]);
        await client.query("update customers set source_party=$1, source_party_id=$3 where lower(btrim(source_party)) = lower($2)", [nextName, currentName, id]);
        await client.query("update parties set name=$1, updated_by=$2, updated_at=now() where id=$3", [nextName, req.user!.id, id]);
      });
    }
  }
  if (parsed.data.active !== undefined) {
    await query("update parties set active=$1, updated_by=$2, updated_at=now() where id=$3", [parsed.data.active, req.user!.id, id]);
  }
  const party = (await query("select * from parties where id=$1", [id])).rows[0];
  await audit(req.user!, "PARTY_UPDATED", "parties", id, current, party);
  res.json({ party });
});

app.delete("/api/orders/:id", requireAuth, requireRole("Master"), async (req, res) => {
  const id = param(req.params.id);
  const oldOrder = await loadOrder(id);
  if(!oldOrder)return res.status(404).json({message:'الأوردر غير موجود'});
  try{await tx(async client=>{
   const run=(sql:string,params:unknown[]=[])=>client.query(sql,params);await lockFinancialPosting(run);
   const current=await client.query("select paid,to_char(created_at at time zone 'Africa/Cairo','YYYY-MM-DD') finance_date from orders where id=$1 for update",[id]);
   const history=await client.query('select id from customer_account_transactions where order_id=$1 limit 1',[id]);
   if(Number(current.rows[0]?.paid)>0||history.rows.length)throw Object.assign(new Error('لا يمكن حذف أوردر مرتبط بدفعات أو حركات مالية مسجلة'),{status:409});
   const archived=await client.query("select p.id from customer_account_periods p join orders o on o.customer_id=p.customer_id where o.id=$1 and p.status='closed' and p.closed_at>=o.created_at limit 1",[id]);
   const linked=config.supabaseUrl&&config.supabaseServiceKey?await supabaseRest<Array<{id:string}>>(`transactions?select=id&backend_order_id=eq.${encodeURIComponent(id)}&limit=1`):[];
   if(archived.rows.length||linked.length)throw Object.assign(new Error('لا يمكن حذف أوردر محفوظ في فترة مغلقة أو مرتبط بحركة مالية'),{status:409});
   if(current.rows[0]?.finance_date)await assertFinancialDateOpen(run,current.rows[0].finance_date);
   await client.query('delete from machine_assignments where order_id=$1',[id]);await client.query('delete from orders where id=$1',[id]);
  });}catch(error){if((error as {status?:number}).status===409)return res.status(409).json({message:(error as Error).message});throw error;}
  await audit(req.user!, "ORDER_DELETED", "orders", id, oldOrder, undefined);
  res.json({ ok: true });
});

app.get("/api/orders/:id/print", requireAuth, requireRole("Master", "Helper", "Operator", "Supervisor", "Worker", "Finishing", "Finish"), async (req, res) => {
  const id = param(req.params.id);
  const order = await loadOrder(id);
  if (!order) return res.status(404).send("Order not found");
  if (!await canReadOrderRecord(req, order)) return res.status(403).send("Forbidden");
  await audit(req.user!, "ORDER_PRINTED", "orders", id);
  res.type("html").send(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${order.order_number}</title><style>
    body{font-family:Arial,Tahoma,sans-serif;margin:32px;color:#222}.header{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #ed1c24;padding-bottom:16px}.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;margin-top:24px}.box{border:1px solid #ddd;padding:12px;border-radius:6px}.sign{height:80px}.print{background:#ed1c24;color:white;border:0;border-radius:6px;padding:10px 20px}@media print{.print{display:none}body{margin:12mm}.box{break-inside:avoid}}
  </style></head><body><button class="print" onclick="print()">طباعة</button><div class="header"><h1>Zunion</h1><h2>أمر شغل</h2></div><div class="grid">
    ${Object.entries(stripFinancial(order, req)).map(([key, value]) => `<div class="box"><strong>${key}</strong><br>${value ?? ""}</div>`).join("")}
    <div class="box sign">توقيع التشغيل</div><div class="box sign">توقيع التشطيب</div>
  </div></body></html>`);
});

app.post("/api/orders/:id/files", requireAuth, requireRole("Master", "Helper", "Operator", "Supervisor", "Worker", "Finishing", "Finish"), upload.array("files", 5), async (req, res) => {
  const id = param(req.params.id);
  const order = await loadOrder(id);
  if (!order) return res.status(404).json({ message: "Order not found" });
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  const saved = [];
  for (const file of files) {
    const ext = path.extname(file.originalname).toLowerCase();
    const storedName = `${file.filename}${ext}`;
    const nextPath = path.join(config.uploadDir, storedName);
    fs.renameSync(file.path, nextPath);
    const result = await query<{ id: string }>(
      `insert into order_files (order_id, file_type, original_name, stored_name, mime_type, size, path, uploaded_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
      [id, req.body.file_type ?? "attachment", sanitizeFileName(file.originalname), storedName, file.mimetype, file.size, storedName, req.user!.id],
    );
    saved.push(result.rows[0]);
  }
  await audit(req.user!, "FILE_UPLOADED", "orders", id, undefined, saved);
  res.status(201).json({ files: saved });
});

app.get("/api/orders/:id/files/:fileId", requireAuth, async (req, res) => {
  const id = param(req.params.id);
  const fileId = param(req.params.fileId);
  const order = await loadOrder(id);
  if (!order) return res.status(404).json({ message: "File not found" });
  if (!await canReadOrderRecord(req, order)) return res.status(403).json({ message: "Forbidden" });
  const { rows } = await query<{ path: string; original_name: string }>("select path, original_name from order_files where id=$1 and order_id=$2", [fileId, id]);
  if (!rows[0]) return res.status(404).json({ message: "File not found" });
  res.download(path.join(config.uploadDir, rows[0].path), rows[0].original_name);
});

app.post("/api/uploads", requireAuth, upload.single("file"), async (req, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ message: "File required" });
  const ext = path.extname(file.originalname).toLowerCase() || ".jpg";
  const storedName = `${file.filename}${ext}`;
  const bytes = fs.readFileSync(file.path);
  try { fs.unlinkSync(file.path); } catch { /* temp cleanup best-effort */ }
  const result = await query<{ id: string }>(
    `insert into photos (original_name, stored_name, mime_type, size, data, uploaded_by) values ($1,$2,$3,$4,$5,$6) returning id`,
    [sanitizeFileName(file.originalname), storedName, file.mimetype, file.size, bytes, req.user!.id],
  );
  const id = result.rows[0].id;
  res.status(201).json({
    url: `/api/photos/${id}`,
    id,
    name: sanitizeFileName(file.originalname),
    mimeType: file.mimetype,
    size: file.size,
  });
});

app.get("/api/photos/:id", requireAuth, async (req, res) => {
  const id = param(req.params.id);
  try {
    const { rows } = await query<{ data: Buffer; mime_type: string; size: number }>(
      "select data, mime_type, size from photos where id = $1", [id],
    );
    if (!rows[0]?.data) return res.status(404).json({ message: "Photo not found" });
    res.setHeader("Content-Type", rows[0].mime_type || "image/jpeg");
    res.setHeader("Content-Length", rows[0].size);
    res.setHeader("Cache-Control", "no-store");
    res.send(rows[0].data);
  } catch {
    return res.status(404).json({ message: "Photo not found" });
  }
});

app.get("/api/files/:name", requireAuth, (req, res) => {
  const name = param(req.params.name);
  const safe = path.basename(name);
  const filePath = path.join(config.uploadDir, safe);
  if (!fs.existsSync(filePath)) return res.status(404).json({ message: "File not found" });
  res.sendFile(filePath);
});

app.get("/api/customers", requireAuth, requireRole("Master", "Helper", "Operator"), async (req, res) => {
  const search = String(req.query.search ?? "");
  const params = search ? [`%${search}%`] : [];
  const where = search ? "where c.name ilike $1 or c.phone ilike $1 or c.code ilike $1 or c.email ilike $1 or c.address ilike $1" : "";
  const { rows } = await query(
    `select c.*, count(o.id)::int as total_orders, coalesce(sum(o.paid) filter (where coalesce(o.type,'') not in (${sqlTypeList(SEWING_TYPES)})),0) as total_paid,
     coalesce(sum(o.remaining) filter (where coalesce(o.type,'') not in (${sqlTypeList(SEWING_TYPES)})),0) as remaining_balance, c.old_balance + coalesce(sum(o.remaining) filter (where coalesce(o.type,'') not in (${sqlTypeList(SEWING_TYPES)})),0) as net_account
     from customers c left join orders o on o.customer_id=c.id ${where}
     group by c.id order by c.updated_at desc`,
    params,
  );
  res.json({ customers: rows });
});

app.post("/api/customers", requireAuth, requireRole("Master", "Helper", "Operator"), async (req, res) => {
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid customer", issues: parsed.error.issues });
  const customer = parsed.data;
  let partyId = customer.source_party_id ? String(customer.source_party_id) : "";
  if (!partyId && customer.source_party) {
    const pn = customer.source_party.trim();
    if (pn) {
      const pid = await query<{ id: string }>("select id from parties where lower(btrim(name)) = lower($1) limit 1", [pn]);
      partyId = pid.rows[0]?.id ?? "";
    }
  }
  const { rows } = await query<{ id: string }>(
    "insert into customers (name, code, phone, email, address, source_party, source_party_id, old_balance, notes) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id",
    [customer.name, customer.code, customer.phone, customer.email, customer.address, customer.source_party, partyId || null, customer.old_balance, customer.notes],
  );
  await ensureCustomerAccount(rows[0].id);
  await audit(req.user!, "CUSTOMER_CREATED", "customers", rows[0].id, undefined, customer);
  res.status(201).json(rows[0]);
});

app.get("/api/customers/:id", requireAuth, requireRole("Master", "Helper", "Operator"), async (req, res) => {
  const id = param(req.params.id);
  const customer = await query("select * from customers where id=$1", [id]);
  if (!customer.rows[0]) return res.status(404).json({ message: "Customer not found" });
  res.json({ customer: customer.rows[0] });
});

app.get("/api/customers/:id/details", requireAuth, requireRole("Master", "Helper", "Operator"), async (req, res) => {
  const id = param(req.params.id);
  const customerResult = await query("select * from customers where id=$1", [id]);
  if (!customerResult.rows[0]) return res.status(404).json({ message: "Customer not found" });
  const customer = customerResult.rows[0];
  const statsResult = await query(
    `select
       count(*)::int as total_orders,
       count(*) filter (where order_status = 'جديد' or work_stage = 'new')::int as pending_orders,
       count(*) filter (where order_status = 'في التشغيل' or work_stage = 'operation')::int as running_orders,
       count(*) filter (where order_status = 'جاهز' or order_status = 'تم التسليم' or work_stage = 'completed')::int as completed_orders,
       count(*) filter (where order_status = 'مشكلة جودة')::int as cancelled_orders,
       coalesce(sum(pieces_count), 0)::int as total_quantity,
       coalesce(sum(total), 0)::numeric as total_revenue
     from orders where customer_id = $1`,
    [id],
  );
  const ordersResult = await query(
    `select o.*, ${CREATOR_NAME_SQL} as creator_name from orders o ${CREATOR_NAME_JOIN} where customer_id=$1 order by created_at desc`,
    [id],
  );
  res.json({
    customer,
    statistics: statsResult.rows[0] || { total_orders: 0, pending_orders: 0, running_orders: 0, completed_orders: 0, cancelled_orders: 0, total_quantity: 0, total_revenue: 0 },
    orders: ordersResult.rows,
  });
});

app.put("/api/customers/:id", requireAuth, requireRole("Master"), async (req, res) => {
  const id = param(req.params.id);
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid customer", issues: parsed.error.issues });
  const old = await query("select * from customers where id=$1", [id]);
  let partyId = parsed.data.source_party_id ? String(parsed.data.source_party_id) : "";
  if (!partyId && parsed.data.source_party) {
    const pn = parsed.data.source_party.trim();
    if (pn) {
      const pid = await query<{ id: string }>("select id from parties where lower(btrim(name)) = lower($1) limit 1", [pn]);
      partyId = pid.rows[0]?.id ?? "";
    }
  }
  await query("update customers set name=$1, code=$2, phone=$3, email=$4, address=$5, source_party=$6, source_party_id=$7, old_balance=$8, notes=$9 where id=$10", [parsed.data.name, parsed.data.code, parsed.data.phone, parsed.data.email, parsed.data.address, parsed.data.source_party, partyId || null, parsed.data.old_balance, parsed.data.notes, id]);
  await audit(req.user!, "CUSTOMER_BALANCE_UPDATED", "customers", id, old.rows[0], parsed.data);
  res.json({ ok: true });
});

app.delete("/api/customers/:id", requireAuth, requireAppPermission("customers.delete"), async (req, res) => {
  const id = param(req.params.id);
  try {
    const old = await query("select * from customers where id=$1", [id]);
    if (!old.rows[0]) return res.status(404).json({ message: "Customer not found" });
    // Orders and money records go only after Master answers the second "are you sure?" (?erase=1).
    const erase = req.query.erase === "1";
    const outcome = await tx(async client => {
      await lockFinancialPosting((sql,params=[])=>client.query(sql,params));
      await client.query('select id from customers where id=$1 for update',[id]);
      const orders = (await client.query("select id, completed_at is not null or coalesce(draft,false) as idle, to_char(created_at at time zone 'Africa/Cairo','YYYY-MM-DD') as finance_date from orders where customer_id=$1 for update",[id])).rows;
      // An accounting period with nothing in it is not a money record.
      const found = (await client.query(`select
        (select count(*) from customer_account_transactions where customer_id=$1)::int as movements,
        (select coalesce(sum(debit),0) from customer_account_transactions where customer_id=$1) as debit,
        (select coalesce(sum(credit),0) from customer_account_transactions where customer_id=$1) as credit,
        (exists(select 1 from customer_account_periods where customer_id=$1 and (opening_balance<>0 or coalesce(closing_balance,0)<>0))
          or exists(select 1 from customer_accounts where customer_id=$1 and opening_balance<>0)
          or exists(select 1 from customers where id=$1 and old_balance<>0)) as balances`,[id])).rows[0];
      const recorded = orders.length > 0 || Number(found.movements) > 0 || Boolean(found.balances);
      if (recorded && !erase) return { confirm: { orders: orders.length, working: orders.filter(order => !order.idle).length, movements: Number(found.movements), debit: Number(found.debit), credit: Number(found.credit) } };
      if (recorded && req.user!.role !== "Master") return { forbidden: true };
      // A closed financial day stays closed, and orders tied to the other finance system stay.
      const run = (sql: string, params: unknown[] = []) => client.query(sql, params);
      for (const date of new Set(orders.map(order => order.finance_date).filter(Boolean))) await assertFinancialDateOpen(run, date);
      if (config.supabaseUrl && config.supabaseServiceKey) {
        for (const order of orders) {
          const linked = await supabaseRest<Array<{id:string}>>(`transactions?select=id&backend_order_id=eq.${encodeURIComponent(order.id)}&limit=1`);
          if (linked.length) throw Object.assign(new Error('لا يمكن حذف العميل: له أوردر مرتبط بحركة مالية'), { status: 409 });
        }
      }
      // A copy of everything removed goes into the audit log.
      const snapshot: Record<string, unknown> = {};
      for (const table of ["customer_account_transactions", "customer_account_periods", "customer_accounts"]) {
        snapshot[table] = (await client.query(`delete from ${table} where customer_id=$1 returning *`, [id])).rows;
      }
      const orderIds = orders.map(order => order.id);
      if (orderIds.length) {
        snapshot.order_items = (await client.query('select * from order_items where order_id = any($1::uuid[])', [orderIds])).rows;
        for (const table of ["production_stage_completions", "machine_assignments"]) {
          snapshot[table] = (await client.query(`delete from ${table} where order_id = any($1::uuid[]) returning *`, [orderIds])).rows;
        }
        snapshot.orders = (await client.query('delete from orders where id = any($1::uuid[]) returning *', [orderIds])).rows;
      }
      await client.query('delete from customers where id=$1',[id]);
      return { recorded, snapshot };
    });
    if (outcome.confirm) return res.status(409).json({ code: "CONFIRM_ERASE", ...outcome.confirm, message: "لهذا العميل أوردرات أو حسابات مسجلة" });
    if (outcome.forbidden) return res.status(403).json({ message: "حذف عميل له أوردرات أو حسابات متاح للمدير (Master) فقط" });
    await audit(req.user!, outcome.recorded ? "CUSTOMER_ERASED" : "CUSTOMER_DELETED", "customers", id, outcome.recorded ? { customer: old.rows[0], ...outcome.snapshot } : old.rows[0]);
    res.json({ ok: true });
  } catch (error) {
    if ((error as {status?:number}).status === 409) return res.status(409).json({ message: (error as Error).message });
    return res.status(500).json({ message: "تعذر حذف العميل", details: error instanceof Error ? error.message : String(error) });
  }
});

app.get("/api/customers/:id/orders", requireAuth, requireRole("Master", "Helper", "Operator"), async (req, res) => {
  const id = param(req.params.id);
  const { rows } = await query(`select o.*, ${CREATOR_NAME_SQL} as creator_name from orders o ${CREATOR_NAME_JOIN} where customer_id=$1 order by created_at desc`, [id]);
  res.json({ orders: rows });
});

// "الكل / جميع العملاء": no customer filter at all, so the statement covers every
// customer's recorded work and payments.
app.get("/api/customer-accounts/transactions", requireAppPermission("customers.view"), requireAuth, async (req, res) => {
  const result = await listTransactions(null, {
    from: String(req.query.from ?? "") || undefined,
    to: String(req.query.to ?? "") || undefined,
    logo: String(req.query.logo ?? "") || undefined,
    entryType: String(req.query.entry_type ?? "") || undefined,
    q: String(req.query.q ?? "") || undefined,
    orderId: String(req.query.order_id ?? "") || undefined,
    limit: Number(String(req.query.limit ?? "200") || 200),
    offset: Number(String(req.query.offset ?? "0") || 0),
  });
  res.json(result);
});

app.get("/api/customer-accounts/:id", requireAppPermission("customers.view"), requireAuth, async (req, res) => {
  const customerId = param(req.params.id);
  const customer = await query("select * from customers where id=$1", [customerId]);
  if (!customer.rows[0]) return res.status(404).json({ message: "Customer not found" });
  const accountId = await ensureCustomerAccount(customerId);
  res.json({ account_id: accountId });
});

// Scoped by customer id only. The order number is an optional refinement, never
// a precondition for loading the account.
app.get("/api/customer-accounts/:id/transactions", requireAppPermission("customers.view"), requireAuth, async (req, res) => {
  const customerId = param(req.params.id);
  const customer = await query("select id from customers where id=$1", [customerId]);
  if (!customer.rows[0]) return res.status(404).json({ message: "Customer not found" });
  await ensureCustomerAccount(customerId);
  const result = await listTransactions(customerId, {
    from: String(req.query.from ?? "") || undefined,
    to: String(req.query.to ?? "") || undefined,
    logo: String(req.query.logo ?? "") || undefined,
    entryType: String(req.query.entry_type ?? "") || undefined,
    q: String(req.query.q ?? "") || undefined,
    orderId: String(req.query.order_id ?? "") || undefined,
    limit: Number(String(req.query.limit ?? "200") || 200),
    offset: Number(String(req.query.offset ?? "0") || 0),
  });
  res.json(result);
});

app.post("/api/customer-accounts/transactions", requireAppPermission("customers.edit"), requireAuth, async (req, res) => {
  const parsed = customerTransactionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid transaction", issues: parsed.error.issues });
  const txn = parsed.data;
  const accountId = await ensureCustomerAccount(txn.customer_id);
  let row: Awaited<ReturnType<typeof createTransaction>>;
  try {
    row = await createTransaction({
      accountId,
      customerId: txn.customer_id,
      txnDate: txn.txn_date,
      entryType: txn.entry_type,
      orderId: txn.order_id ?? null,
      description: txn.description,
      logo: txn.logo,
      quantity: txn.quantity,
      price: txn.price,
      debit: txn.debit,
      credit: txn.credit,
      clientKey: txn.client_key,
      createdBy: req.user!.id,
    });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === "ZUNION_ORDER_MISMATCH") return res.status(400).json({ message: "الأوردر لا ينتمي لهذا العميل" });
    if (code === "ZUNION_PERIOD_CLOSED") return res.status(409).json({ message: "هذه الفترة المحاسبية مغلقة ولا يمكن تعديل حركاتها" });
    if (code === "ZUNION_ORDER_ALREADY_CHARGED") return res.status(409).json({ message: "هذا الأوردر مدين بالفعل في كشف العميل" });
    throw err;
  }
  await audit(req.user!, txn.entry_type === "charge" ? "CUSTOMER_ACCOUNT_CHARGED" : "CUSTOMER_ACCOUNT_PAID", "customer_account_transactions", row.id, undefined, {
    customer_id: txn.customer_id,
    order_id: txn.order_id,
    entry_type: txn.entry_type,
    debit: txn.debit,
    credit: txn.credit,
  });
  res.status(201).json({ transaction: row });
});

// Correcting what was already entered in a customer account is for Master only.
app.delete("/api/customer-accounts/transactions/:id", requireAppPermission("customers.edit"), requireAuth, requireRole("Master"), async (req, res) => {
  const txnId = param(req.params.id);
  const customerId = String(req.query.customer_id ?? "");
  const before = await query("select * from customer_account_transactions where id=$1", [txnId]);
  let deleted = false;
  try {
    deleted = await deleteTransaction(txnId, customerId);
  } catch (err) {
    if ((err as { code?: string })?.code === "ZUNION_PERIOD_CLOSED") return res.status(409).json({ message: "هذه الفترة المحاسبية مغلقة ولا يمكن تعديل حركاتها" });
    throw err;
  }
  if (!deleted) return res.status(404).json({ message: "Transaction not found" });
  await audit(req.user!, "CUSTOMER_ACCOUNT_TRANSACTION_DELETED", "customer_account_transactions", txnId, before.rows[0]);
  res.json({ ok: true });
});

app.patch("/api/customer-accounts/transactions/:id", requireAppPermission("customers.edit"), requireAuth, requireRole("Master"), async (req, res) => {
  const txnId = param(req.params.id);
  const parsed = customerTransactionUpdateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid transaction update", issues: parsed.error.issues });
  const body = parsed.data;
  const before = await query("select * from customer_account_transactions where id=$1", [txnId]);
  const updated = await updateTransaction(txnId, body.customer_id, {
    txnDate: body.txn_date,
    description: body.description,
    logo: body.logo,
    quantity: body.quantity,
    price: body.price,
    credit: body.credit,
  }).catch((err: unknown) => {
    if ((err as { code?: string })?.code === "ZUNION_PERIOD_CLOSED") return "CLOSED" as const;
    throw err;
  });
  if (updated === "CLOSED") return res.status(409).json({ message: "هذه الفترة المحاسبية مغلقة ولا يمكن تعديل حركاتها" });
  if (!updated) return res.status(404).json({ message: "Transaction not found" });
  if (before.rows[0]) {
    await audit(req.user!, "CUSTOMER_ACCOUNT_TRANSACTION_UPDATED", "customer_account_transactions", txnId, before.rows[0], updated);
  }
  res.json({ transaction: updated });
});

// Statement lines that come from an order are corrected on the order itself:
// only its count, price and paid amount, and only by Master.
const orderEntrySchema = z.object({
  customer_id: z.string().uuid(),
  quantity: z.coerce.number().int().min(0).max(1_000_000).optional(),
  price: z.coerce.number().min(0).max(100_000_000).optional(),
  paid: z.coerce.number().min(0).max(100_000_000).optional(),
});
app.patch("/api/customer-accounts/order-entries/:orderId", requireAppPermission("customers.edit"), requireAuth, requireRole("Master"), async (req, res) => {
  const orderId = z.string().uuid().safeParse(req.params.orderId);
  const parsed = orderEntrySchema.safeParse(req.body);
  if (!orderId.success || !parsed.success) return res.status(400).json({ message: "بيانات التعديل غير صالحة" });
  const { customer_id, quantity, price, paid } = parsed.data;
  const amounts = "select quantity, price, paid, total from orders where id=$1";
  const change = await tx(async client => {
    const run = (sql: string, params: unknown[] = []) => client.query(sql, params);
    await lockFinancialPosting(run);
    const found = await client.query(
      "select quantity, price, paid, total, to_char(coalesce(delivery_date, created_at::date),'YYYY-MM-DD') as finance_date from orders where id=$1 and customer_id=$2 and draft=false for update",
      [orderId.data, customer_id]);
    if (!found.rows[0]) return null;
    await assertFinancialDateOpen(run, found.rows[0].finance_date);
    await client.query("update orders set quantity=coalesce($2, quantity), price=coalesce($3, price), paid=coalesce($4, paid), updated_by=$5 where id=$1",
      [orderId.data, quantity ?? null, price ?? null, paid ?? null, req.user!.id]);
    const { finance_date: _date, ...before } = found.rows[0];
    return { before, after: (await client.query(amounts, [orderId.data])).rows[0] };
  });
  if (!change) return res.status(404).json({ message: "الأوردر غير موجود في حساب هذا العميل" });
  await audit(req.user!, "CUSTOMER_ACCOUNT_ORDER_CORRECTED", "orders", orderId.data, change.before, change.after);
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* حساب العميل: period-aware ledger, manual payments, new periods      */
/* ------------------------------------------------------------------ */
const ledgerCustomerId = z.string().uuid();

function sendLedgerError(res: express.Response, error: unknown, fallback: string) {
  const status = typeof (error as { status?: unknown })?.status === "number" ? (error as { status: number }).status : 0;
  const code = (error as { code?: string })?.code;
  if (status && status < 500 && typeof code === "string" && code.startsWith("ZUNION_")) {
    return res.status(status).json({ message: error instanceof Error ? error.message : fallback, code });
  }
  if (code === "ZUNION_ORDER_MISMATCH") return res.status(400).json({ message: "الأوردر لا ينتمي لهذا العميل" });
  console.error("account ledger failed", error instanceof Error ? error.message : String(error));
  return res.status(500).json({ message: fallback });
}

function ledgerActor(req: express.Request) {
  const session = loadAppSessionCookie(req);
  return { id: req.user?.id ?? null, name: session?.fullName || session?.username || req.user?.email || null };
}

app.get("/api/account-balances", requireAppPermission("customers.view"), requireAuth, async (_req, res) => {
  try {
    return res.json({ balances: await getBalances() });
  } catch (error) {
    return sendLedgerError(res, error, "تعذر تحميل أرصدة العملاء");
  }
});

app.get("/api/finance/customer-payments", requireAppPermission("customers.view"), requireAuth, async (_req, res) => {
  try {
    return res.json({ transactions: await getCustomerPaymentReceipts() });
  } catch (error) {
    return sendLedgerError(res, error, "تعذر تحميل دفعات العملاء");
  }
});

app.get("/api/account-ledger/:customerId", requireAppPermission("customers.view"), requireAuth, async (req, res) => {
  const customerId = ledgerCustomerId.safeParse(param(req.params.customerId));
  if (!customerId.success) return res.status(400).json({ message: "معرّف العميل غير صالح" });
  const periodRaw = String(req.query.period_id ?? "");
  const periodId = periodRaw ? ledgerCustomerId.safeParse(periodRaw) : null;
  if (periodId && !periodId.success) return res.status(400).json({ message: "معرّف الفترة غير صالح" });
  try {
    const result = await getLedger(customerId.data, {
      periodId: periodId?.success ? periodId.data : undefined,
      limit: Number(String(req.query.limit ?? "2000") || 2000),
      offset: Number(String(req.query.offset ?? "0") || 0),
    });
    return res.json(result);
  } catch (error) {
    return sendLedgerError(res, error, "تعذر تحميل حساب العميل، يرجى المحاولة مرة أخرى");
  }
});

const accountPaymentSchema = z.object({
  amount: z.number().positive().max(1_000_000_000),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  method: z.string().min(1).max(40),
  notes: z.string().max(500).default(""),
  client_key: z.string().min(8).max(120),
  period_id: z.string().uuid().optional(),
});

app.post("/api/account-ledger/:customerId/payments", requireAppPermission("customers.edit"), requireAuth, async (req, res) => {
  const customerId = ledgerCustomerId.safeParse(param(req.params.customerId));
  if (!customerId.success) return res.status(400).json({ message: "معرّف العميل غير صالح" });
  const parsed = accountPaymentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "بيانات الدفعة غير صحيحة. تأكد من المبلغ والتاريخ وطريقة الدفع." });
  const cents = Math.round(parsed.data.amount * 100);
  if (Math.abs(parsed.data.amount * 100 - cents) > 1e-6) return res.status(400).json({ message: "المبلغ يجب ألا يزيد عن خانتين عشريتين" });
  if (!isAccountDate(parsed.data.date)) return res.status(400).json({ message: "تاريخ الدفع غير صحيح" });
  if (!(await getPaymentMethods()).some((method) => method.value === parsed.data.method)) return res.status(400).json({ message: "طريقة الدفع غير موجودة" });
  try {
    const exists = await query("select 1 from customers where id = $1", [customerId.data]);
    if (!exists.rows[0]) return res.status(404).json({ message: "العميل غير موجود" });
    const row = await recordPayment(customerId.data, {
      amount: parsed.data.amount,
      date: parsed.data.date,
      method: parsed.data.method,
      notes: parsed.data.notes,
      clientKey: parsed.data.client_key,
      expectedPeriodId: parsed.data.period_id ?? null,
      createdBy: req.user!.id,
    });
    invalidateFinancialReads();
    await audit(req.user!, "CUSTOMER_ACCOUNT_PAID", "customer_account_transactions", row.id, undefined, {
      customer_id: customerId.data,
      amount: parsed.data.amount,
      method: parsed.data.method,
      period_id: parsed.data.period_id ?? null,
    }).catch(() => undefined);
    await tryNotify(() => financeChanged(`account-payment:${row.id}`, "دفعة عميل جديدة", "تم تسجيل دفعة في حساب العميل", customerId.data));
    return res.status(201).json({ ok: true, transaction: { id: row.id } });
  } catch (error) {
    return sendLedgerError(res, error, "تعذر حفظ الدفعة، يرجى المحاولة مرة أخرى");
  }
});

app.post("/api/account-ledger/:customerId/periods", requireAuth, requireRole("Master", "Helper"), async (req, res) => {
  const customerId = ledgerCustomerId.safeParse(param(req.params.customerId));
  if (!customerId.success) return res.status(400).json({ message: "معرّف العميل غير صالح" });
  const parsed = z.object({
    client_key: z.string().min(8).max(120),
    expected_period_id: z.string().uuid().optional(),
    effective_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "طلب غير صحيح" });
  try {
    const result = await openNewPeriod(customerId.data, ledgerActor(req), {
      clientKey: parsed.data.client_key,
      expectedPeriodId: parsed.data.expected_period_id ?? null,
      effectiveDate: parsed.data.effective_date ?? null,
    });
    if (!result.repeated) {
      await audit(req.user!, "CUSTOMER_ACCOUNT_PERIOD_OPENED", "customer_account_periods", result.period.id, result.previous ?? undefined, {
        customer_id: customerId.data,
        seq: result.period.seq,
        opening_balance: Number(result.period.opening_balance),
        transfer_reference: result.reference,
        pre_transfer_balance: result.preTransferBalance,
      }).catch(() => undefined);
    }
    return res.status(result.repeated ? 200 : 201).json({ ok: true, repeated: result.repeated, reference: result.reference, preTransferBalance: result.preTransferBalance, period: { id: result.period.id, seq: result.period.seq } });
  } catch (error) {
    return sendLedgerError(res, error, "تعذر فتح حساب جديد، يرجى المحاولة مرة أخرى");
  }
});

app.get("/api/products", requireAuth, async (_req, res) => {
  const { rows } = await query("select * from products order by updated_at desc, created_at desc");
  res.json({ products: rows });
});

app.post("/api/products", requireAuth, requireRole("Master", "Helper", "Operator", "Supervisor"), async (req, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid product", issues: parsed.error.issues });
  const product = parsed.data;
  const { rows } = await query<{ id: string }>(
    `insert into products (product_name, details, logo_placement, default_quantity, default_price, quality, status, product_image, logo_image, unit)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,coalesce(nullif($10,''),'قطعة'))
     returning id`,
    [
      product.productName,
      product.details,
      product.logoPlacement,
      product.defaultQuantity,
      product.defaultPrice ?? null,
      product.quality,
      product.status,
      product.productImage,
      product.logoImage,
      product.unit ?? "",
    ],
  );
  await audit(req.user!, "PRODUCT_CREATED", "products", rows[0].id, undefined, { ...product, productImage: "", logoImage: "" });
  res.status(201).json(rows[0]);
});

app.put("/api/products/:id", requireAuth, requireRole("Master", "Supervisor"), async (req, res) => {
  const id = param(req.params.id);
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid product", issues: parsed.error.issues });
  const product = parsed.data;
  await query(
    `update products set product_name=$1, details=$2, logo_placement=$3, default_quantity=$4, default_price=$5,
     quality=$6, status=$7, product_image=$8, logo_image=$9, unit=coalesce(nullif($11,''),unit)
     where id=$10`,
    [
      product.productName,
      product.details,
      product.logoPlacement,
      product.defaultQuantity,
      product.defaultPrice ?? null,
      product.quality,
      product.status,
      product.productImage,
      product.logoImage,
      id,
      product.unit ?? "",
    ],
  );
  await audit(req.user!, "PRODUCT_UPDATED", "products", id, undefined, { ...product, productImage: "", logoImage: "" });
  res.json({ ok: true });
});

app.delete("/api/products/:id", requireAuth, requireRole("Master"), async (req, res) => {
  const id = param(req.params.id);
  await query("delete from products where id=$1", [id]);
  await audit(req.user!, "PRODUCT_DELETED", "products", id);
  res.json({ ok: true });
});

app.get("/api/search/orders", requireAuth, async (req, res) => {
  const search = String(req.query.q ?? "");
  const params = search ? [`%${search}%`] : [];
  const where = search ? "where o.order_number ilike $1 or o.customer_name_snapshot ilike $1 or o.customer_code_snapshot ilike $1 or o.phone_snapshot ilike $1 or o.source_party ilike $1 or i.product_name ilike $1" : "";
  const scope = orderScope(loadAppSessionCookie(req));
  const { rows } = await query(`select distinct o.* from orders o left join order_items i on i.order_id=o.id ${where ? `${where.replace("where ", "where (")}) and ${scope}` : `where ${scope}`} order by created_at desc`, params);
  res.json({ orders: (await resolveOrderCreators(rows)).map((row) => stripFinancial(row, req)) });
});

app.get("/api/search", requireAuth, async (req, res) => {
  const q = String(req.query.q ?? "").trim();
  const limit = 10;
  const empty = { orders: [], ordersTotal: 0, customers: [], customersTotal: 0, products: [], productsTotal: 0, users: [], usersTotal: 0 };
  if (!q) return res.json(empty);
  const pattern = `%${q}%`;
  const session = loadAppSessionCookie(req);
  const may = (key: PermissionKey) => appSessionHasPermission(session, key);
  const orderSearch = "(o.order_number ilike $1 or o.customer_name_snapshot ilike $1 or o.customer_code_snapshot ilike $1 or o.phone_snapshot ilike $1 or o.source_party ilike $1 or o.product_name_snapshot ilike $1 or o.type ilike $1 or o.notes ilike $1 or o.message_text ilike $1 or o.quality_notes ilike $1 or o.production_notes ilike $1 or o.finishing_notes ilike $1 or to_char(o.delivery_date,'DD-MM-YYYY') ilike $1 or cast(o.delivery_date as text) ilike $1 or cast(o.status as text) ilike $1 or cast(o.work_stage as text) ilike $1)";
  const orderFilters = [orderSearch, orderScope(session)];
  const orderParams: unknown[] = [pattern];
  const orderWhere = `where ${orderFilters.join(" and ")}`;

  const customerSearch = "(c.name ilike $1 or c.code ilike $1 or c.phone ilike $1 or c.email ilike $1 or c.address ilike $1 or c.source_party ilike $1 or c.notes ilike $1)";
  const productSearch = "(p.product_name ilike $1 or p.details ilike $1 or p.quality ilike $1 or p.logo_placement ilike $1 or cast(p.status as text) ilike $1)";
  const userSearch = "(u.full_name ilike $1 or u.username ilike $1 or u.email ilike $1 or cast(u.role as text) ilike $1)";

  const [orders, customers, products, users, orderCount, customerCount, productCount, userCount] = await Promise.all([
    query(`select distinct o.* from orders o left join order_items i on i.order_id=o.id ${orderWhere} order by created_at desc limit ${limit}`, orderParams),
    query(`select c.*, count(o.id)::int as total_orders from customers c left join orders o on o.customer_id=c.id where ${customerSearch} group by c.id order by c.updated_at desc limit ${limit}`, [pattern]),
    query(`select * from products p where ${productSearch} order by p.updated_at desc limit ${limit}`, [pattern]),
    query(`select u.id, u.username, u.full_name, u.email, u.role::text as role, u.is_active, u.last_login_at, u.created_at from users u where ${userSearch} order by u.updated_at desc limit ${limit}`, [pattern]),
    query(`select count(distinct o.id)::int as n from orders o left join order_items i on i.order_id=o.id ${orderWhere}`, orderParams),
    query(`select count(*)::int as n from customers c where ${customerSearch}`, [pattern]),
    query(`select count(*)::int as n from products p where ${productSearch}`, [pattern]),
    query(`select count(*)::int as n from users u where ${userSearch}`, [pattern]),
  ]);

  res.json({
    orders: (await resolveOrderCreators(orders.rows)).map((row) => stripFinancial(row, req)),
    ordersTotal: orderCount.rows[0]?.n ?? 0,
    customers: may("customers.view") ? customers.rows : [],
    customersTotal: may("customers.view") ? customerCount.rows[0]?.n ?? 0 : 0,
    products: may("products.view") ? products.rows : [],
    productsTotal: may("products.view") ? productCount.rows[0]?.n ?? 0 : 0,
    users: may("users.view") ? users.rows : [],
    usersTotal: may("users.view") ? userCount.rows[0]?.n ?? 0 : 0,
  });
});

const itemBody = z.object({
  product_name: z.string().min(1),
  details: z.string().optional().default(""),
  logo_place: z.string().optional().default(""),
  quantity: z.coerce.number().int().min(0).default(1),
  price: z.coerce.number().min(0).default(0),
  quality: z.string().optional().default(""),
  status: z.string().optional().default("NEW"),
});

app.post("/api/orders/:id/items", requireAuth, requireRole("Master", "Helper"), async (req, res) => {
  const id = param(req.params.id);
  const parsed = itemBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid item", issues: parsed.error.issues });
  const { rows } = await query<{ id: string }>(
    "insert into order_items (order_id, product_name, details, logo_place, quantity, price, quality, status) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id",
    [id, parsed.data.product_name, parsed.data.details, parsed.data.logo_place, parsed.data.quantity, parsed.data.price, parsed.data.quality, parsed.data.status],
  );
  await audit(req.user!, "ORDER_ITEM_CREATED", "orders", id, undefined, parsed.data);
  res.status(201).json(rows[0]);
});

app.put("/api/orders/:id/items/:itemId", requireAuth, requireRole("Master", "Helper", "Worker", "Finishing", "Finish"), async (req, res) => {
  const id = param(req.params.id);
  const itemId = param(req.params.itemId);
  const parsed = itemBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid item", issues: parsed.error.issues });
  await query("update order_items set product_name=$1, details=$2, logo_place=$3, quantity=$4, price=$5, quality=$6, status=$7 where id=$8 and order_id=$9", [parsed.data.product_name, parsed.data.details, parsed.data.logo_place, parsed.data.quantity, parsed.data.price, parsed.data.quality, parsed.data.status, itemId, id]);
  await audit(req.user!, "ORDER_ITEM_UPDATED", "orders", id, undefined, parsed.data);
  res.json({ ok: true });
});

app.delete("/api/orders/:id/items/:itemId", requireAuth, requireRole("Master", "Helper"), async (req, res) => {
  const id = param(req.params.id);
  const itemId = param(req.params.itemId);
  await query("delete from order_items where id=$1 and order_id=$2", [itemId, id]);
  await audit(req.user!, "ORDER_ITEM_DELETED", "orders", id, { itemId });
  res.json({ ok: true });
});

app.get("/api/monthly-periods", requireAuth, requireRole("Master", "Helper"), async (_req, res) => {
  const { rows } = await query("select * from monthly_periods order by year desc, month desc");
  res.json({ periods: rows });
});

app.post("/api/monthly-periods", requireAuth, requireRole("Master", "Helper"), async (req, res) => {
  const parsed = z.object({ month: z.coerce.number().int().min(1).max(12), year: z.coerce.number().int().min(2000), notes: z.string().optional().default("") }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid month", issues: parsed.error.issues });
  const { rows } = await query<{ id: string }>("insert into monthly_periods (month, year, notes, opened_by) values ($1,$2,$3,$4) on conflict (month, year) do update set notes=excluded.notes returning id", [parsed.data.month, parsed.data.year, parsed.data.notes, req.user!.id]);
  await audit(req.user!, "MONTH_OPENED", "monthly_periods", rows[0].id, undefined, parsed.data);
  res.status(201).json(rows[0]);
});

app.get("/api/expenses", requireAppPermission("expenses.view"), requireAuth, async (_req, res) => {
  const { rows } = await query("select * from expenses order by created_at desc");
  res.json({ expenses: rows });
});

app.post("/api/expenses", requireAppPermission("expenses.create"), (_req,res)=>{
 res.status(410).json({code:'FINANCE_LEGACY_WRITE_RETIRED',message:'تم تحديث نظام الحركات المالية. افتح المصروفات والإيرادات لتسجيل الحركة وتأكيد حفظها.'});
});

app.get("/api/incomes", requireAppPermission("revenues.view"), requireAuth, async (_req, res) => {
  const { rows } = await query("select * from incomes order by created_at desc");
  res.json({ incomes: rows });
});

app.post("/api/incomes", requireAppPermission("revenues.create"), (_req,res)=>{
 res.status(410).json({code:'FINANCE_LEGACY_WRITE_RETIRED',message:'تم تحديث نظام الحركات المالية. افتح المصروفات والإيرادات لتسجيل الحركة وتأكيد حفظها.'});
});

app.get("/api/reports/monthly-summary", requireAppPermission("reports.view"), (_req,res)=>{
 res.status(410).json({code:'FINANCE_LEGACY_REPORT_RETIRED',message:'تم تحديث التقرير المالي. افتح التقارير لعرض الحركات المؤكدة.'});
});

app.get("/api/dashboard/summary", requireAuth, async (req, res) => {
  const where = `where ${orderScope(loadAppSessionCookie(req))}`;
  const { rows } = await query(`select
    count(*)::int as total_orders,
    count(*) filter (where status='NEW')::int as new_orders,
    count(*) filter (where status in ('SENT_TO_WORKER','WORKER_STARTED'))::int as in_production,
    count(*) filter (where status in ('SENT_TO_FINISH','FINISH_STARTED'))::int as in_finishing,
    count(*) filter (where status='READY')::int as ready_orders,
    count(*) filter (where status='DELIVERED')::int as delivered_orders,
    coalesce(sum(remaining),0) as total_unpaid_balance,
    count(*) filter (where delivery_date in (current_date, current_date + interval '1 day'))::int as today_tomorrow_deliveries
    from orders o ${where}`);
  res.json({ summary: stripFinancial(rows[0], req) });
});

app.get("/api/dashboard/alerts", requireAuth, async (req, res) => {
  const where = `where ${orderScope(loadAppSessionCookie(req))}`;
  const { rows } = await query(`select id, order_number, customer_name_snapshot, delivery_date, status, remaining, updated_at
    from orders o ${where}
    order by delivery_date asc nulls last`);
  const now = Date.now();
  const alerts = rows.flatMap((order) => {
    const result = [];
    const delivery = order.delivery_date ? new Date(order.delivery_date) : null;
    if (delivery) {
      const diff = Math.round((delivery.setHours(0,0,0,0) - new Date().setHours(0,0,0,0)) / 86400000);
      if (diff === 0) result.push({ type: "DELIVERY_TODAY", order });
      if (diff === 1) result.push({ type: "DELIVERY_TOMORROW", order });
    }
    if (order.status === "READY") result.push({ type: "READY_NOT_MESSAGED", order });
    if (Number(order.remaining) > 0 && financialAllowed(req)) result.push({ type: "REMAINING_BALANCE", order });
    if (now - new Date(order.updated_at).getTime() > 3 * 86400000 && !["DELIVERED", "CANCELLED"].includes(order.status)) result.push({ type: "STUCK_STAGE", order });
    return result;
  });
  res.json({ alerts });
});

app.get("/api/audit", requireAuth, requireRole("Master"), async (_req, res) => {
  const { rows } = await query("select * from audit_logs order by created_at desc limit 500");
  res.json({ audit: rows });
});

const financeTransactionBody = z.object({
  transaction_type: z.enum(["income", "expense", "إيراد", "مصروف"]),
  date: z.string().refine(value=>isAccountDate(value)&&Number(value.slice(0,4))>=2000&&Number(value.slice(0,4))<=2100),
  description: z.string().max(1000).default(""),
  amount: z.coerce.number().positive().max(1_000_000_000).refine(n => Number(n.toFixed(2))===n),
  expense_type: z.string().max(100).default(""),
  account_destination: z.string().trim().min(1).max(100),
  client_key: z.string().uuid(),
  supplier_id: z.string().uuid().optional(),
  payment_source_id: z.string().uuid().optional(),
  item_name: z.string().trim().max(150).optional(),
  payment_method: z.string().trim().max(100).optional(),
  from_name: z.string().trim().max(150).optional(),
  backend_order_id: z.string().uuid().optional(),
  quantity: z.coerce.number().int().positive().max(1_000_000_000).optional(),
  unit_price: z.coerce.number().min(0).max(1_000_000_000).refine(n => Number(n.toFixed(2))===n).optional(),
}).superRefine((row,ctx)=>{
 if((row.quantity===undefined)!==(row.unit_price===undefined) ||
   (row.quantity!==undefined && row.unit_price!==undefined && BigInt(row.quantity)*BigInt(Math.round(row.unit_price*100))!==BigInt(Math.round(row.amount*100))))
  ctx.addIssue({code:'custom',message:'Quantity and unit price must equal the transaction amount',path:['amount']});
});
function normalizeTransactionType(value: string) { return value === "إيراد" || value === "income" ? "income" : "expense"; }

app.get("/api/finance/customer-ledger/:customerId", requireAppPermission("customers.view"), requireFinanceSession, async (req,res) => {
 const id=ledgerCustomerId.safeParse(param(req.params.customerId));
 if(!id.success)return res.status(400).json({message:"معرّف العميل غير صالح"});
 try {
  const {from,to}=financeRange(req.query.from,req.query.to);
  const offset=Number(req.query.offset??0);if(!Number.isInteger(offset)||offset<0)return res.status(400).json({message:"حدود الصفحة غير صحيحة"});
  const last=new Date(Date.parse(to)-86400000).toISOString().slice(0,10);
  const {rows:customers}=await query("select id,name,code,phone,source_party as party from customers where id=$1",[id.data]);
  if(!customers.length)return res.status(404).json({message:"العميل غير موجود"});
  const statement=await listTransactions(id.data,{from,to:last,limit:100,offset,excludeDrafts:true});
  const {rows:periods}=await query("select * from customer_account_periods where customer_id=$1 order by seq",[id.data]);
  const active=periods.find(p=>p.status==='active');
  const rows=statement.transactions.map(row=>({...row,kind:row.entry_type,party:customers[0].party,payment_method:(row as any).payment_method||row.description?.match(/^طريقة الدفع: ([^—]+)/)?.[1]?.trim()||null,balance:Number(decimalSum([statement.openingBalance,(row as any).running_movement]))}));
  res.json({customer:customers[0],periods,period:{id:active?.id??"",seq:active?.seq??0,status:active?.status??"closed",openingBalance:statement.openingBalance,closingBalance:statement.balance,opened_at:from,closed_at:null,carriedIn:statement.openingBalance,snapshotClosing:null,driftAfterClose:0,minOpenDate:null,legacyClose:false},closing:null,
   summary:{totalWork:statement.totalDebit,totalPayments:statement.totalCredit,currentBalance:statement.balance,operationCount:statement.total},rows,total:statement.total,hasMore:statement.hasMore});
 }catch(error){return sendLedgerError(res,error,"تعذر تحميل حساب العميل لهذه الفترة");}
});

app.get("/api/finance/report", requireAppPermission("reports.view"), async (req,res) => {
 const year=Number(req.query.year);
 if(!Number.isInteger(year)||year<2000||year>2100)return res.status(400).json({message:"السنة غير صحيحة"});
 try {
  const rows=await readFinancialPeriod(supabaseRest,`${year}-01-01`,`${year+1}-01-01`);
  res.json({monthlyRows:Array.from({length:12},(_,i)=>{const month=`${year}-${String(i+1).padStart(2,"0")}`;const summary=summarizeRows(rows.filter(row=>String(row.date).startsWith(month)));return {month,income:summary.incomeTotal,expense:summary.expenseTotal,net:summary.netTotal};})});
 }catch{res.status(503).json({message:"تعذر تحميل التقرير المالي"});}
});

app.get('/api/finance/order-options',requireAppPermission('orders.view'),requireFinanceSession,async(req,res)=>{
 const text=String(req.query.q??'').trim();if(!text||text.length>100)return res.json({orders:[]});
 try{const result=await query('select id,order_number,customer_name_snapshot as customer_name from orders where order_number ilike $1 order by created_at desc limit 20',[text.replace(/[\\%_]/g,'\\$&')+'%']);res.json({orders:result.rows});}
 catch{res.status(503).json({message:'تعذر تحميل أرقام الأوردرات'});}
});
app.get('/api/finance/periods',requireFinanceSession,async(_req,res)=>{
 try {const result=await query(`select p.*,to_char(p.from_date,'YYYY-MM-DD') as from_date,to_char(p.to_date,'YYYY-MM-DD') as to_date,
 coalesce(t.amount,0)::text as opening_balance from financial_periods p left join financial_period_transfers t on t.target_id=p.id order by p.from_date desc,p.kind limit 200`);res.json({periods:result.rows});}
 catch {res.status(503).json({message:'تعذر تحميل الفترات المالية'});}
});
app.post('/api/finance/periods',requireFinanceSession,async(req,res)=>{
 const session=loadAppSessionCookie(req)!;
 if(!appSessionHasPermission(session,'expenses.create')||!appSessionHasPermission(session,'revenues.create'))return res.status(403).json({message:'تتطلب إدارة الفترات صلاحية إضافة المصروفات والإيرادات'});
 const parsed=z.object({kind:z.enum(['week','month','quarter','year']),anchor:z.string().refine(value=>isAccountDate(value)&&Number(value.slice(0,4))>=2000&&Number(value.slice(0,4))<=2100)}).safeParse(req.body);
 if(!parsed.success)return res.status(400).json({message:'بيانات الفترة غير صحيحة'});
 try {const period=await tx(client=>openFinancialPeriod((sql,params=[])=>client.query(sql,params),parsed.data.kind,parsed.data.anchor,session.email??session.username??''));res.status(201).json({period});}
 catch {res.status(503).json({message:'تعذر تأكيد فتح الفترة'});}
});
app.post('/api/finance/periods/transfer',requireFinanceSession,async(req,res)=>{
 const session=loadAppSessionCookie(req)!;
 if(!appSessionHasPermission(session,'expenses.create')||!appSessionHasPermission(session,'revenues.create'))return res.status(403).json({message:'ليس لديك صلاحية ترحيل الصافي'});
 const parsed=z.object({sourceId:z.string().uuid(),targetId:z.string().uuid()}).safeParse(req.body);
 if(!parsed.success)return res.status(400).json({message:'الفترات المحددة غير صحيحة'});
 try {const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const transfer=await tx(client=>transferFinancialPeriod((sql,params=[])=>client.query(sql,params),parsed.data.sourceId,parsed.data.targetId,session.email??session.username??'',today,(from,to)=>financialRows(supabaseRest,from,to,undefined,(sql,params=[])=>client.query(sql,params))));
 invalidateFinancialReads();res.status(201).json({transfer});}
 catch(error){res.status((error as {status?:number}).status===409?409:503).json({message:(error as {status?:number}).status===409?(error as Error).message:'تعذر تأكيد ترحيل الصافي. أعد المحاولة بنفس الفترات'});}
});
app.get("/api/finance/payment-sources", requireFinanceSession, async (_req,res)=>{
 try {res.json({sources:await supabaseRest("payment_sources?select=id,name&order=name.asc&limit=500")});}
 catch {res.status(503).json({message:"تعذر تحميل مصادر الدفع المسجلة"});}
});
for(const [route,table] of [["suppliers","suppliers"],["payment-sources","payment_sources"]] as const){
 app.post(`/api/finance/${route}`,requireFinanceSession,async(req,res)=>{
  const session=loadAppSessionCookie(req)!;
  if(!appSessionHasPermission(session,"expenses.create")&&!appSessionHasPermission(session,"revenues.create"))return res.status(403).json({message:"ليس لديك صلاحية الإضافة"});
  const parsed=z.object({name:z.string().trim().min(1).max(table==='suppliers'?150:100)}).safeParse(req.body);
  if(!parsed.success)return res.status(400).json({message:"الاسم غير صحيح"});
  const name=parsed.data.name;const hex=crypto.createHash('sha256').update(`zunion-catalog:${table}:${name.toLowerCase()}`).digest('hex');
  const id=`${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
  try{
   const path=`${table}?select=id,name&id=eq.${id}`;let rows=await supabaseRest<Array<{id:string;name:string}>>(path);
   if(!rows.length){try{rows=await supabaseRest(table,{method:'POST',body:JSON.stringify([{id,name}])});}catch{rows=await supabaseRest(path);}}
   if(!rows[0]?.id)throw Error('Missing catalog persistence confirmation');
   res.status(201).json({record:rows[0]});
  }catch{res.status(503).json({message:"تعذر تأكيد الحفظ. احتفظ بالاسم وأعد المحاولة"});}
 });
}
app.get("/api/finance/suppliers", requireFinanceSession, async (_req,res)=>{
 try {const suppliers=await supabaseRest<Array<{id:string;name:string}>>("suppliers?select=id,name&order=name.asc&limit=500");res.json({suppliers});}
 catch {res.status(503).json({code:"SUPPLIER_SOURCE_UNAVAILABLE",message:"تعذر الوصول إلى سجلات الموردين الحالية. لم يتم عرض أرصدة افتراضية."});}
});
app.get("/api/finance/suppliers/:supplierId/ledger", requireFinanceSession, async (req,res)=>{
 const id=z.string().uuid().safeParse(param(req.params.supplierId));if(!id.success)return res.status(400).json({message:"معرّف المورد غير صالح"});
 try {
  const {from,to}=financeRange(req.query.from,req.query.to);const offset=Number(req.query.offset??0);
  if(!Number.isInteger(offset)||offset<0)return res.status(400).json({message:"حدود الصفحة غير صحيحة"});
  const suppliers=await supabaseRest<Array<{id:string}>>(`suppliers?select=id&id=eq.${id.data}&limit=1`);
  if(!suppliers.length)return res.status(404).json({message:"المورد غير موجود"});
  const summary=summarizeRows(await financialRows(supabaseRest,from,to,id.data),"",offset,100);
  const orderIds=[...new Set(summary.transactions.map(row=>row.order_id).filter((value):value is string=>typeof value==="string"&&z.string().uuid().safeParse(value).success))];
  if(orderIds.length){const orders=await query<{id:string;order_number:string}>('select id,order_number from orders where id=any($1::uuid[])',[orderIds]);const numbers=new Map(orders.rows.map(row=>[row.id,row.order_number]));const missing=orderIds.filter(id=>!numbers.has(id));if(missing.length){const legacy=await supabaseRest<Array<{id:string;order_number:string}>>(`orders?select=id,order_number&id=in.(${missing.join(',')})`);for(const order of legacy)numbers.set(order.id,order.order_number);}for(const row of summary.transactions)if(row.order_id)row.detail_number=numbers.get(row.order_id)??row.detail_number;}
  res.json(summary);
 }catch {res.status(503).json({code:"SUPPLIER_SOURCE_UNAVAILABLE",message:"تعذر تحميل حركات المورد من السجلات الحالية"});}
});

// حساب يومية العامل. /api/finance already requires dailyAccounts.view and an unlocked maintenance password.
const workerEntryBody = z.object({
  date: z.string().refine(value => isAccountDate(value) && Number(value.slice(0,4)) >= 2000 && Number(value.slice(0,4)) <= 2100),
  kind: z.enum(["wage", "payment", "deduction"]),
  amount: z.coerce.number().positive().max(10_000_000).refine(n => Number(n.toFixed(2)) === n),
  notes: z.string().trim().max(500).default(""),
  payment_method: z.string().trim().max(100).default(""),
  client_key: z.string().uuid(),
});
const WORKER_BALANCE_SQL = "coalesce(sum(case when kind='wage' then amount else -amount end),0)::text";

app.get("/api/finance/workers", requireFinanceSession, requireSalaries, async (_req, res) => {
  const { rows } = await query(
    `select w.id, w.name, w.department, w.active from workers w
     where w.active or exists (select 1 from worker_account_entries e where e.worker_id = w.id)
     order by w.name`,
  );
  res.json({ workers: rows });
});

app.get("/api/finance/workers/:workerId/ledger", requireFinanceSession, requireSalaries, async (req, res) => {
  const id = z.string().uuid().safeParse(param(req.params.workerId));
  if (!id.success) return res.status(400).json({ message: "معرّف العامل غير صالح" });
  const { from, to } = financeRange(req.query.from, req.query.to);
  const worker = (await query("select id, name from workers where id=$1", [id.data])).rows[0];
  if (!worker) return res.status(404).json({ message: "العامل غير موجود" });
  const [entries, before] = await Promise.all([
    query(
      `select id, to_char(entry_date,'YYYY-MM-DD') as date, kind, amount::text, notes, payment_method, created_by
       from worker_account_entries where worker_id=$1 and entry_date >= $2::date and entry_date < $3::date
       order by entry_date, created_at, id`,
      [id.data, from, to],
    ),
    query<{ balance: string }>(`select ${WORKER_BALANCE_SQL} as balance from worker_account_entries where worker_id=$1 and entry_date < $2::date`, [id.data, from]),
  ]);
  const sum = (kind: string) => decimalSum(entries.rows.filter(row => row.kind === kind).map(row => row.amount));
  const opening = decimalSum([before.rows[0]?.balance ?? "0"]);
  const wages = sum("wage"), payments = sum("payment"), deductions = sum("deduction");
  const negative = (value: string) => value.startsWith("-") ? value.slice(1) : `-${value}`;
  res.json({
    worker, entries: entries.rows,
    opening: Number(opening), wages: Number(wages), payments: Number(payments), deductions: Number(deductions),
    balance: Number(decimalSum([opening, wages, negative(payments), negative(deductions)])),
  });
});

app.post("/api/finance/workers/:workerId/entries", requireFinanceSession, requireSalaries, async (req, res) => {
  const session = loadAppSessionCookie(req)!;
  if (!appSessionHasPermission(session, "expenses.create")) return res.status(403).json({ message: "ليس لديك صلاحية الإضافة" });
  const id = z.string().uuid().safeParse(param(req.params.workerId));
  const parsed = workerEntryBody.safeParse(req.body);
  if (!id.success || !parsed.success) return res.status(400).json({ message: "بيانات الحركة غير صحيحة" });
  const { date, kind, amount, notes, payment_method, client_key } = parsed.data;
  const entry = await tx(async client => {
    const run = (sql: string, params: unknown[] = []) => client.query(sql, params);
    await lockFinancialPosting(run);
    const worker = await client.query("select id from workers where id=$1", [id.data]);
    if (!worker.rows.length) throw Object.assign(new Error("العامل غير موجود"), { status: 404 });
    // A retried save finds the first one by its key instead of posting twice.
    const columns = "id, worker_id, to_char(entry_date,'YYYY-MM-DD') as date, kind, amount::text";
    const existing = await client.query(`select ${columns} from worker_account_entries where client_key=$1`, [client_key]);
    if (existing.rows[0]) {
      const row = existing.rows[0];
      if (row.worker_id !== id.data || row.date !== date || row.kind !== kind || Number(row.amount) !== amount)
        throw Object.assign(new Error("مفتاح الحفظ مستخدم لحركة مختلفة"), { status: 409 });
      return row;
    }
    await assertFinancialDateOpen(run, date);
    return (await client.query(
      `insert into worker_account_entries(worker_id,entry_date,kind,amount,notes,payment_method,client_key,created_by)
       values($1,$2,$3,$4,$5,$6,$7,$8) returning ${columns}`,
      [id.data, date, kind, amount.toFixed(2), notes, kind === "payment" ? payment_method : "", client_key, session.fullName || session.username || session.email || ""],
    )).rows[0];
  }).catch((error: { status?: number; message: string }) => {
    if (!error.status) throw error;
    res.status(error.status).json({ message: error.message });
    return null;
  });
  if (!entry) return;
  invalidateFinancialReads();
  res.status(201).json({ entry });
});

app.delete("/api/finance/workers/entries/:entryId", requireFinanceSession, requireSalaries, requireAuth, requireRole("Master"), async (req, res) => {
  const id = z.string().uuid().safeParse(param(req.params.entryId));
  if (!id.success) return res.status(400).json({ message: "معرّف الحركة غير صالح" });
  try {
    const removed = await tx(async client => {
      const run = (sql: string, params: unknown[] = []) => client.query(sql, params);
      await lockFinancialPosting(run);
      const found = await client.query("select *, to_char(entry_date,'YYYY-MM-DD') as day from worker_account_entries where id=$1 for update", [id.data]);
      if (!found.rows[0]) return null;
      await assertFinancialDateOpen(run, found.rows[0].day);
      await client.query("delete from worker_account_entries where id=$1", [id.data]);
      return found.rows[0];
    });
    if (!removed) return res.status(404).json({ message: "الحركة غير موجودة" });
    invalidateFinancialReads();
    await audit(req.user!, "WORKER_ENTRY_DELETED", "worker_account_entries", id.data, removed);
    res.json({ ok: true });
  } catch (error) {
    if ((error as { status?: number }).status === 409) return res.status(409).json({ message: (error as Error).message });
    throw error;
  }
});

// مرتبات البصمة → يومية العامل: shown for review first, then added once per employee and month.
const attendanceMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const attendanceEntryKey = (employeeId: string, month: string) => {
  const hex = crypto.createHash("sha256").update(`zunion-attendance-wage:${employeeId}:${month}`).digest("hex");
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
};

async function attendanceWageRows(month: string) {
  const payroll = await monthPayroll(month);
  const [links, workers, added] = await Promise.all([
    query<{ id: string; worker_id: string | null }>("select id, worker_id from attendance_employees"),
    query<{ id: string; name: string }>("select id, name from workers where active"),
    query<{ client_key: string; amount: string }>("select client_key::text, amount::text from worker_account_entries where client_key = any($1::uuid[])",
      [payroll.map((row) => attendanceEntryKey(row.id, month))]),
  ]);
  const linked = new Map(links.rows.map((row) => [row.id, row.worker_id]));
  const byName = new Map(workers.rows.map((row) => [normalizeName(row.name), row.id]));
  const done = new Map(added.rows.map((row) => [row.client_key, Number(row.amount)]));
  return payroll.map((row) => ({
    employeeId: row.id, name: row.name, amount: row.amount, days: row.days, hours: row.hours, payMethod: row.payMethod,
    incompleteDays: row.incompleteDays, workerId: linked.get(row.id) ?? byName.get(normalizeName(row.name)) ?? "",
    added: done.get(attendanceEntryKey(row.id, month)) ?? null,
  }));
}

app.get("/api/finance/workers/attendance", requireFinanceSession, requireSalaries, async (req, res) => {
  const month = attendanceMonth.safeParse(req.query.month);
  if (!month.success) return res.status(400).json({ message: "اختر الشهر" });
  res.json({ rows: await attendanceWageRows(month.data) });
});

app.post("/api/finance/workers/attendance", requireFinanceSession, requireSalaries, async (req, res) => {
  const session = loadAppSessionCookie(req)!;
  if (!appSessionHasPermission(session, "expenses.create")) return res.status(403).json({ message: "ليس لديك صلاحية الإضافة" });
  const parsed = z.object({ month: attendanceMonth, items: z.array(z.object({ employeeId: z.string().uuid(), workerId: z.string().uuid() })).min(1).max(500) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "اختر العمال المطلوب إضافتهم" });
  const { month, items } = parsed.data;
  // Amounts are recomputed here: the browser only says which employee is which worker.
  const rows = new Map((await attendanceWageRows(month)).map((row) => [row.employeeId, row]));
  const [year, number] = month.split("-").map(Number);
  const monthEnd = `${month}-${String(new Date(Date.UTC(year, number, 0)).getUTCDate()).padStart(2, "0")}`;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());
  if (today < `${month}-01`) return res.status(400).json({ message: "الشهر لم يبدأ بعد" });
  const date = today < monthEnd ? today : monthEnd;
  try {
    const added = await tx(async client => {
      const run = (sql: string, params: unknown[] = []) => client.query(sql, params);
      await lockFinancialPosting(run);
      await assertFinancialDateOpen(run, date);
      let count = 0;
      for (const item of items) {
        const row = rows.get(item.employeeId);
        const worker = await client.query("select id from workers where id=$1", [item.workerId]);
        if (!row || !row.amount || !worker.rows.length) continue;
        await client.query("update attendance_employees set worker_id=$2 where id=$1", [item.employeeId, item.workerId]);
        const inserted = await client.query(
          `insert into worker_account_entries(worker_id,entry_date,kind,amount,notes,client_key,created_by)
           values($1,$2,'wage',$3,$4,$5,$6) on conflict (client_key) do nothing returning id`,
          [item.workerId, date, row.amount.toFixed(2), `من البصمة ${month}: ${row.days} يوم · ${row.hours} ساعة`,
           attendanceEntryKey(item.employeeId, month), session.fullName || session.username || session.email || ""],
        );
        count += inserted.rows.length;
      }
      return count;
    });
    invalidateFinancialReads();
    res.status(201).json({ added });
  } catch (error) {
    if ((error as { status?: number }).status === 409) return res.status(409).json({ message: (error as Error).message });
    throw error;
  }
});

// تقرير ربح الأوردر (مخفي في الواجهة لحد ما أسعار الخامات تتسجل). Master only.
app.get("/api/finance/order-profit", requireFinanceSession, requireAuth, requireRole("Master"), async (req, res) => {
  const { from, to } = financeRange(req.query.from, req.query.to);
  const { rows } = await query(
    `select o.id, o.order_number, o.customer_name_snapshot as customer, coalesce(o.total,0)::float8 as price,
       c.materials::float8 as materials, c.wages::float8 as wages
     from orders o left join order_costs c on c.order_id=o.id
     where not o.draft and o.work_stage <> 'cancelled'
       and (o.created_at at time zone 'Africa/Cairo')::date >= $1::date and (o.created_at at time zone 'Africa/Cairo')::date < $2::date
     order by o.created_at desc`,
    [from, to],
  );
  res.json({ orders: rows });
});

app.put("/api/finance/order-profit/:orderId", requireFinanceSession, requireAuth, requireRole("Master"), async (req, res) => {
  const money = z.coerce.number().min(0).max(100_000_000);
  const id = z.string().uuid().safeParse(param(req.params.orderId));
  const parsed = z.object({ materials: money, wages: money }).safeParse(req.body);
  if (!id.success || !parsed.success) return res.status(400).json({ message: "أرقام غير صحيحة" });
  if (!(await query("select 1 from orders where id=$1", [id.data])).rows.length) return res.status(404).json({ message: "الأوردر غير موجود" });
  await query(
    `insert into order_costs(order_id,materials,wages,updated_by) values($1,$2,$3,$4)
     on conflict (order_id) do update set materials=excluded.materials, wages=excluded.wages, updated_by=excluded.updated_by, updated_at=now()`,
    [id.data, parsed.data.materials, parsed.data.wages, req.user!.email],
  );
  res.json({ ok: true });
});

app.get("/api/finance/years", requireFinanceSession, async (_req,res) => {
 try { res.json({years:await availableYears(supabaseRest)}); }
 catch {res.status(503).json({message:"تعذر تحميل السنوات المحاسبية"});}
});
app.get("/api/finance/transactions", requireFinanceSession, async (req,res) => {
 try {
  const {from,to}=financeRange(req.query.from,req.query.to);
  const offset=Number(req.query.offset ?? 0),limit=Number(req.query.limit ?? 100);
  if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>500) return res.status(400).json({message:"حدود الصفحة غير صحيحة"});
  const rows=await readFinancialPeriod(supabaseRest,from,to);
  res.json(summarizeRows(rows,String(req.query.account??""),offset,limit));
 }catch(error){res.status((error as {status?:number}).status===400?400:503).json({message:"تعذر تحميل المعاملات المالية للفترة المطلوبة"});}
});

app.post("/api/finance/transactions", requireFinanceSession, async (req, res) => {
  const parsed = financeTransactionBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "بيانات المعاملة غير صحيحة." });
  const session = loadAppSessionCookie(req)!;
  const { client_key, ...fields } = parsed.data;
  const transaction = { ...fields, ...(session.userId&&session.authSource!=='local'?{added_by:session.userId}:{}),
   ...(session.userId?{actor_id:session.userId,actor_store:session.authSource==='local'?'backend':'supabase',actor_name:session.fullName||session.username||session.email||''}:{}),
   amount: fields.amount.toFixed(2), transaction_type: normalizeTransactionType(fields.transaction_type) };
  const action = transaction.transaction_type === "income" ? "revenues.create" : "expenses.create";
  if (!appSessionHasPermission(session, action)) return res.status(403).json({error:"ليس لديك صلاحية إضافة هذه المعاملة"});
  // A stable account-scoped UUID gives retries and concurrent requests ONE primary
  // key in the original transactions table; no mirrored cash records or 2-DB commit.
  const hex = crypto.createHash("sha256").update(`zunion-finance-v1:${session.userId ?? session.email}:${client_key}`).digest("hex");
  const id = `${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
  const path = `transactions?id=eq.${id}&select=*`;
  try {
    const persisted=await tx(async client=>{
    const run=(sql:string,params:unknown[]=[])=>client.query(sql,params);
    await lockFinancialPosting(run);
    let rows = await supabaseRest<Array<Record<string, unknown>>>(path);
    if (!rows.length) {
      await assertFinancialDateOpen(run,transaction.date);
      if(transaction.backend_order_id){
       if(!appSessionHasPermission(session,'orders.view'))return res.status(403).json({error:'ليس لديك صلاحية ربط الأوردر'});
       const order=await client.query('select id from orders where id=$1',[transaction.backend_order_id]);
       if(!order.rows.length)return res.status(404).json({error:'الأوردر غير موجود'});
      }
      if(transaction.payment_source_id){
       const sources=await supabaseRest<Array<{id:string;name:string}>>(`payment_sources?select=id,name&id=eq.${transaction.payment_source_id}&limit=1`);
       if(!sources[0])return res.status(404).json({error:"مصدر الدفع غير موجود"});
       if(sources[0].name!==transaction.account_destination)return res.status(400).json({error:"اسم مصدر الدفع لا يطابق الحساب المحدد"});
      }
      if(transaction.supplier_id){
       const suppliers=await supabaseRest<Array<{id:string}>>(`suppliers?select=id&id=eq.${transaction.supplier_id}&limit=1`);
       if(!suppliers.length)return res.status(404).json({error:"المورد غير موجود"});
       // Verify the actual supplier link column before a write. Never strip it
       // and accidentally save an unassigned financial movement.
       await supabaseRest(`transactions?select=id&supplier_id=eq.${transaction.supplier_id}&limit=1`);
      }
      try { rows = await supabaseRest<Array<Record<string, unknown>>>("transactions", {method:"POST", body:JSON.stringify([{id,...transaction}])}); }
      catch { rows = await supabaseRest<Array<Record<string, unknown>>>(path); if (!rows.length) throw new Error("persistence failed"); }
    }
    const row = rows[0];
    if (!row?.id) throw new Error("Missing persistence confirmation");
    if (Object.entries(transaction).some(([key,value]) => ["amount","quantity","unit_price"].includes(key) ? Number(row[key]) !== Number(value) : String(row[key] ?? "") !== String(value))) {
      return res.status(409).json({error:"مفتاح الحفظ مستخدم لمعاملة مختلفة. راجع المعاملة قبل إعادة المحاولة"});
    }
    return row;
    });
    if(res.headersSent)return;
    invalidateFinancialReads();
    // Notifications cannot turn a committed transaction into a reported failure.
    await tryNotify(() => financeChanged(`transaction:${id}`, "معاملة مالية جديدة", "تم تسجيل معاملة مالية جديدة", id)).catch(()=>undefined);
    return res.status(201).json({ transaction: persisted });
  } catch(error) {
    if(res.headersSent)return;
    if((error as {status?:number}).status===409)return res.status(409).json({error:(error as Error).message});
    return res.status(503).json({error:"تعذر تأكيد حفظ المعاملة. احتفظ بالبيانات وأعد المحاولة بنفس الطلب"});
  }
});

app.use((error: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (["ZUNION_MACHINE_UNAVAILABLE","ZUNION_MACHINE_QUEUED"].includes((error as {code?:string})?.code||"")) return res.status(409).json({message:(error as Error).message});
  if ((error as {code?:string})?.code === "ZUNION_INELIGIBLE") return res.status(409).json({message:(error as Error).message});
  const detail = error instanceof Error ? (error.stack || error.message) : String(error);
  console.error(`[500] ${req.method} ${req.path}`, detail);
  const message = error instanceof Error ? error.message : "Internal server error";
  res.status(500).json({ message: config.nodeEnv === "production" ? "تعذر حفظ الأوردر حالياً. حاول مرة أخرى." : message });
});

async function initialize() {
  try {
    await ensureSchema();
  } catch (error) {
    console.error("Schema bootstrap failed; starting anyway.", error);
  }
  try {
    if(config.nodeEnv!=='production'&&!process.env.VERCEL)await ensureSeededUsers({ forcePassword: false });
  } catch (error) {
    console.error("User seeding failed; starting anyway.", error);
  }
}
function start() {
  ready = initialize();
  if (!process.env.VERCEL) void ready.then(() => {
    app.listen(config.port, () => console.log(`Zunion API listening on ${config.port}`));
  });
}
void start();
export default app;
