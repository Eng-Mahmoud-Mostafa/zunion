import { supabase } from "../lib/supabase";

const localTransactionsKey = "zunion-local-transactions-v1";
const localOrdersKey = "zunion-local-orders-v2";

export type DbOrder = {
  id: string;
  order_number: string | number | null;
  customer_name: string | null;
  client_name?: string | null;
  customer_name_snapshot?: string | null;
  phone: string | null;
  party: string | null;
  source_person?: string | null;
  source_party?: string | null;
  service_type: string | null;
  order_type?: string | null;
  product_name_snapshot?: string | null;
  pieces_count: number | null;
  quantity?: number | null;
  received_date: string | null;
  delivery_date: string | null;
  total: number | null;
  paid: number | null;
  remaining: number | null;
  operation_status: string | null;
  finishing_status: string | null;
  delivery_status: string | null;
  order_status?: string | null;
  status?: string | null;
  work_stage?: string | null;
  workStage?: string | null;
  machine_name?: string | null;
  worker_name?: string | null;
  production_notes?: string | null;
  quality_notes?: string | null;
  created_by?: string | null;
  created_by_name?: string | null;
  creator_name?: string | null;
  logo_name?: string | null;
  logo_place?: string | null;
  logo_status?: string | null;
  logo_image_url?: string | null;
  created_at: string | null;
};

export type DbTransaction = {
  id: string;
  transaction_type: string | null;
  kind?: string | null;
  date: string | null;
  description: string | null;
  amount: number | null;
  value?: number | null;
  total?: number | null;
  expense_type: string | null;
  account_destination: string | null;
  customer_name?: string | null;
  detail_number?: string | number | null;
  order_id?: string | null;
  added_by?: string | null;
  created_at: string | null;
};

export type DashboardStats = {
  financialAvailable?: boolean;
  financialError?: string;
  incomeTotal: number;
  expenseTotal: number;
  netTotal: number;
  newOrders: number;
  inOperation: number;
  inFinishing: number;
  ready: number;
  latestOrders: DbOrder[];
  allOrders?: DbOrder[];
  latestExpenses: DbTransaction[];
  latestRevenues: DbTransaction[];
};

export type OperationStats = {
  inOperation: number;
  inFinishing: number;
  readyToSend: number;
  deliveryToday: number;
  orders: DbOrder[];
};

export type ReportsData = {
  incomeTotal: number;
  expenseTotal: number;
  netTotal: number;
  monthlyRows: Array<{ month: string; income: number; expense: number; net: number }>;
};

const incomeValues = new Set(["إيراد", "الايراد", "الإيراد", "income"]);
const expenseValues = new Set(["مصروف", "مصروفات", "expense"]);

function emptyDashboardStats(): DashboardStats {
  return {
    incomeTotal: 0,
    expenseTotal: 0,
    netTotal: 0,
    newOrders: 0,
    inOperation: 0,
    inFinishing: 0,
    ready: 0,
    latestOrders: [],
    latestExpenses: [],
    latestRevenues: [],
  };
}

function emptyOperationStats(): OperationStats {
  return {
    inOperation: 0,
    inFinishing: 0,
    readyToSend: 0,
    deliveryToday: 0,
    orders: [],
  };
}

function emptyReportsData(): ReportsData {
  return {
    incomeTotal: 0,
    expenseTotal: 0,
    netTotal: 0,
    monthlyRows: [],
  };
}

function warnSupabaseRead(scope: string, error: unknown) {
  console.warn(`[Zunion] Supabase read failed in ${scope}. Showing empty state.`, error);
}

function loadLocalOrders(): DbOrder[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const rows = JSON.parse(localStorage.getItem(localOrdersKey) || "[]") as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      ...row,
      customer_name: row.client_name ?? row.customer_name ?? null,
      phone: row.phone ?? null,
      party: row.source_person ?? row.party ?? null,
      service_type: row.order_type ?? row.service_type ?? null,
      pieces_count: row.quantity ?? row.pieces_count ?? null,
      workStage: row.workStage ?? row.work_stage ?? null,
      work_stage: row.workStage ?? row.work_stage ?? null,
    })) as DbOrder[];
  } catch {
    localStorage.removeItem(localOrdersKey);
    return [];
  }
}

function toNumber(value: unknown) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

function transactionAmount(row: DbTransaction) {
  return toNumber(row.amount ?? row.value ?? row.total);
}

function isIncome(row: DbTransaction) {
  return incomeValues.has(String(row.transaction_type || row.kind || "").trim());
}

function isExpense(row: DbTransaction) {
  return expenseValues.has(String(row.transaction_type || row.kind || "").trim());
}

function inMonth(row: DbTransaction, month: number, year: number) {
  const raw = row.date || row.created_at;
  if (!raw) return false;
  const date = new Date(raw);
  return date.getFullYear() === year && date.getMonth() + 1 === month;
}

function monthKey(row: DbTransaction) {
  const date = new Date(row.date || row.created_at || "");
  if (Number.isNaN(date.getTime())) return "غير محدد";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function orderStage(row: DbOrder) {
  return String(row.workStage || row.work_stage || row.order_status || "").trim();
}

let backendOrdersPending: Promise<DbOrder[]> | null = null;
async function queryOrders(limit?: number) {
  const serverBacked = import.meta.env.VITE_USE_SERVER_AUTH === "true" || (typeof window !== "undefined" && !["localhost","127.0.0.1"].includes(window.location.hostname));
  if(serverBacked){
    // Use the same scoped feed/creator metadata as order tables, never a separate user directory.
    if(!backendOrdersPending){
      backendOrdersPending=fetch("/api/orders",{credentials:"include",cache:"no-store"}).then(async response=>{
        if(!response.ok)throw new Error("تعذر تحميل الأوردرات");
        const data=await response.json();return (data.orders??[]) as DbOrder[];
      });
      const pending=backendOrdersPending;void pending.finally(()=>{if(backendOrdersPending===pending)backendOrdersPending=null;}).catch(()=>undefined);
    }
    const rows=await backendOrdersPending;return limit?rows.slice(0,limit):rows;
  }
  const localRows = loadLocalOrders();
  if (!supabase) return limit ? localRows.slice(0, limit) : localRows;
  if (localRows.length) return limit ? localRows.slice(0, limit) : localRows;
  let query = supabase.from("orders").select("*").order("created_at", { ascending: false });
  if (limit) query = query.limit(limit);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as DbOrder[];
}

async function queryTransactions(limit?: number) {
  const response = await fetch(`/api/finance/transactions${limit ? `?limit=${limit}` : ""}`, {credentials:"include",cache:"no-store"});
  if (!response.ok) throw new Error("تعذر تحميل البيانات المالية أو لا توجد صلاحية");
  return (await response.json()).transactions as DbTransaction[];
}

export async function getLatestOrders(limit = 5) {
  try {
    return await queryOrders(limit);
  } catch (error) {
    warnSupabaseRead("getLatestOrders", error);
    return [];
  }
}

export async function getLatestExpenses(limit = 5) {
  try {
    const rows = await queryTransactions();
    return rows.filter(isExpense).slice(0, limit);
  } catch (error) {
    warnSupabaseRead("getLatestExpenses", error);
    return [];
  }
}

export async function getLatestRevenues(limit = 5) {
  try {
    const rows = await queryTransactions();
    return rows.filter(isIncome).slice(0, limit);
  } catch (error) {
    warnSupabaseRead("getLatestRevenues", error);
    return [];
  }
}

export async function getDashboardStats(includeFinance=true): Promise<DashboardStats> {
  try {
    const now = new Date();
    const [allOrders, financial] = await Promise.all([queryOrders(),includeFinance?getMonthlyFinancialStats(now.getMonth()+1,now.getFullYear()).then(stats=>({stats,error:''})).catch(error=>({stats:null,error:error instanceof Error?error.message:'تعذر تحميل البيانات المالية'})):Promise.resolve({stats:null,error:''})]);
    const orders=allOrders.slice(0,10),finance=financial.stats;
    const transactions=finance?.transactions??[];
    const incomeTotal=finance?.incomeTotal??0,expenseTotal=finance?.expenseTotal??0,netTotal=finance?.netTotal??0;
    return {
      financialAvailable:finance!==null,
      financialError:financial.error,
      incomeTotal,
      expenseTotal,
      netTotal,
      newOrders: allOrders.filter((order) => ["new", "جديد", "أوردر جديد"].includes(orderStage(order))).length,
      inOperation: allOrders.filter((order) => orderStage(order) === "operation" || String(order.operation_status || "").trim() === "قيد التشغيل").length,
      inFinishing: allOrders.filter((order) => orderStage(order) === "finishing" || String(order.finishing_status || "").trim() === "قيد التشطيب").length,
      ready: allOrders.filter((order) => orderStage(order) === "completed" || ["جاهز", "جاهز للإرسال"].includes(String(order.delivery_status || order.finishing_status || "").trim())).length,
      latestOrders: orders,
      allOrders,
      latestExpenses: transactions.filter(isExpense).slice(0, 5),
      latestRevenues: transactions.filter(isIncome).slice(0, 5),
    };
  } catch (error) {
    warnSupabaseRead("getDashboardStats", error);
    throw error;
  }
}

export async function getMonthlyFinancialStats(month: number, year: number, accountDestination = "", offset = 0) {
  const from = `${year}-${String(month).padStart(2,"0")}-01`;
  const to = `${month === 12 ? year+1 : year}-${String(month === 12 ? 1 : month+1).padStart(2,"0")}-01`;
  const response = await fetch(`/api/finance/transactions?${new URLSearchParams({from,to,account:accountDestination,offset:String(offset),limit:"100"})}`,{credentials:"include",cache:"no-store"});
  if (!response.ok) {
    if (response.status === 423) window.dispatchEvent(new Event("finance-locked"));
    const payload = await response.json().catch(()=>({}));
    throw new Error(payload.message || "تعذر تحميل البيانات المالية");
  }
  return await response.json() as {incomeTotal:number;expenseTotal:number;netTotal:number;transactions:DbTransaction[];total:number;sources:Array<{name:string;net:string}>};
}

export async function createTransaction(input: {
  transaction_type: string;
  date: string;
  description: string;
  amount: number;
  expense_type: string;
  account_destination: string;
  added_by?: string;
  client_key: string;
  supplier_id?: string;
  payment_source_id?: string;
  item_name?: string;
  quantity?: number;
  unit_price?: number;
  payment_method?: string;
  from_name?: string;
  backend_order_id?: string;
}) {
  const response = await fetch("/api/finance/transactions", {
    method: "POST",
    signal: AbortSignal.timeout(30000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 423) window.dispatchEvent(new Event("finance-locked"));
    throw new Error(payload.error || payload.message || "تعذر تأكيد حفظ المعاملة. احتفظ بالبيانات وأعد المحاولة");
  }
  if (!payload.transaction?.id) throw new Error("لم يؤكد الخادم حفظ المعاملة");
  window.dispatchEvent(new Event("finance-changed"));

  return payload.transaction as DbTransaction;
}

export async function getOperationStats(): Promise<OperationStats> {
  try {
    const orders = await queryOrders();
    return {
      inOperation: orders.filter((order) => orderStage(order) === "operation" || String(order.operation_status || "").trim() === "قيد التشغيل").length,
      inFinishing: orders.filter((order) => orderStage(order) === "finishing" || String(order.finishing_status || "").trim() === "قيد التشطيب").length,
      readyToSend: orders.filter((order) => orderStage(order) === "completed" || String(order.finishing_status || order.delivery_status || "").trim() === "جاهز للإرسال").length,
      deliveryToday: orders.filter((order) => order.delivery_date === todayIso()).length,
      orders,
    };
  } catch (error) {
    warnSupabaseRead("getOperationStats", error);
    return emptyOperationStats();
  }
}

export async function getReportsData(month: number, year: number): Promise<ReportsData> {
 const response=await fetch(`/api/finance/report?year=${year}`,{credentials:"include",cache:"no-store"});
 if(!response.ok)throw new Error("تعذر تحميل التقرير المالي أو لا توجد صلاحية");
 const {monthlyRows}=await response.json() as {monthlyRows:ReportsData["monthlyRows"]};
 const selected=monthlyRows.find(row=>row.month===`${year}-${String(month).padStart(2,"0")}`);
 return {incomeTotal:selected?.income??0,expenseTotal:selected?.expense??0,netTotal:selected?.net??0,monthlyRows};
}
