import { query } from "./db.js";
import { isAccountDate } from "./accountDates.js";

type Row = Record<string, any>;
type Rest = <T>(path: string, init?: RequestInit) => Promise<T>;

// Monetary summation uses decimal strings and integer arithmetic; the database
// remains the original ledger. Do not classify transfers/opening balances as cash.
export function decimalSum(values: unknown[]): string {
  const parts = values.map((value) => {
    const text = String(value ?? "0");
    if (!/^-?\d+(\.\d+)?$/.test(text))
      throw new Error("Invalid stored financial amount");
    const [whole, fraction = ""] = text.split(".");
    return {
      digits:
        BigInt(whole.replace("-", "") + fraction) *
        (whole.startsWith("-") ? -1n : 1n),
      scale: fraction.length,
    };
  });
  const scale = Math.max(2, ...parts.map((p) => p.scale));
  const total = parts.reduce(
    (sum, p) => sum + p.digits * 10n ** BigInt(scale - p.scale),
    0n,
  );
  const digits = (total < 0n ? -total : total)
    .toString()
    .padStart(scale + 1, "0");
  return `${total < 0n ? "-" : ""}${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
}
export function financeRange(from: unknown, to: unknown) {
  const current = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date())
    .split("-");
  const year = Number(current[0]),
    month = Number(current[1]);
  const start = String(from ?? `${year}-${String(month).padStart(2, "0")}-01`);
  const end = String(
    to ??
      `${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2, "0")}-01`,
  );
  if (
    !isAccountDate(start) ||
    !isAccountDate(end) ||
    start >= end ||
    (Date.parse(end) - Date.parse(start)) / 86400000 > 366
  )
    throw Object.assign(new Error("الفترة غير صحيحة"), { status: 400 });
  return { from: start, to: end };
}

export async function financialRows(
  rest: Rest,
  from: string,
  to: string,
  supplierId?: string,
  sqlRunner: typeof query = query,
) {
  const original: Row[] = [];
  // Fetch only the requested period. REST's default 1000-row cap must never
  // silently truncate the totals. Fail visibly if the controlled bound is hit.
  for (let offset = 0; offset < 50000; offset += 500) {
    const rows = await rest<Row[]>(
      `transactions?select=*&date=gte.${from}&date=lt.${to}&order=date.asc,id.asc&offset=${offset}&limit=500${supplierId ? `&supplier_id=eq.${supplierId}` : ""}`,
    );
    original.push(...rows);
    if (rows.length < 500) break;
    if (offset === 49500) throw new Error("الفترة كبيرة جداً. اختر فترة أقصر");
  }
  const { rows: payments } = supplierId
    ? { rows: [] }
    : await sqlRunner(
        `select 'customer-payment:'||t.id::text as id,'income' as transaction_type,
 to_char(t.txn_date,'YYYY-MM-DD') as date,t.description,t.credit::text as amount,'دفعة عميل' as expense_type,
 ''::text as account_destination,
 c.name as customer_name,t.customer_id,t.order_id,null::text as detail_number,t.created_at
 from customer_account_transactions t join customers c on c.id=t.customer_id
 where t.entry_type='payment' and t.order_id is null and t.txn_date >= $1::date and t.txn_date < $2::date
 order by t.txn_date,t.id`,
        [from, to],
      );
  // Money paid to workers (حساب يومية العامل) is an expense of the same period.
  const { rows: wages } = supplierId
    ? { rows: [] }
    : await sqlRunner(
        `select 'worker-payment:'||e.id::text as id,'expense' as transaction_type,
 to_char(e.entry_date,'YYYY-MM-DD') as date,
 'دفعة للعامل '||w.name||case when e.notes<>'' then ' — '||e.notes else '' end as description,
 e.amount::text as amount,'أجور عمال' as expense_type,''::text as account_destination,e.payment_method,
 e.created_at
 from worker_account_entries e join workers w on w.id=e.worker_id
 where e.kind='payment' and e.entry_date >= $1::date and e.entry_date < $2::date
 order by e.entry_date,e.id`,
        [from, to],
      );
  // What the purchasing officer paid («تم الشراء») is an expense of the day he closed it.
  const { rows: purchases } = supplierId
    ? { rows: [] }
    : await sqlRunner(
        `select 'purchase:'||r.id::text as id,'expense' as transaction_type,
 to_char(r.fulfilled_at at time zone 'Africa/Cairo','YYYY-MM-DD') as date,
 'مشتريات: '||r.item||' × '||trim_scale(r.quantity)::text as description,
 r.total_price::text as amount,'مشتريات' as expense_type,''::text as account_destination,
 r.fulfilled_at as created_at
 from purchase_requests r
 where r.status in ('done','received') and r.total_price > 0
 and (r.fulfilled_at at time zone 'Africa/Cairo')::date >= $1::date and (r.fulfilled_at at time zone 'Africa/Cairo')::date < $2::date
 order by r.fulfilled_at,r.id`,
        [from, to],
      );
  return [...original.map(row=>({...row,order_id:row.backend_order_id??row.order_id})), ...payments, ...wages, ...purchases];
}

const negate = (value: unknown) =>
  String(value).startsWith("-") ? String(value).slice(1) : `-${value}`;

export function summarizeRows(
  rows: Row[],
  account = "",
  offset = 0,
  limit = 100,
) {
  const isIncome = (r: Row) =>
    ["income", "إيراد", "الإيراد", "الايراد"].includes(r.transaction_type);
  const isExpense = (r: Row) =>
    ["expense", "مصروف", "مصروفات"].includes(r.transaction_type);
  const filtered = account
    ? rows.filter((r) => r.account_destination === account)
    : rows;
  const income = decimalSum(filtered.filter(isIncome).map((r) => r.amount));
  const expense = decimalSum(filtered.filter(isExpense).map((r) => r.amount));
  const names = [
    ...new Set(rows.map((r) => r.account_destination).filter(Boolean)),
  ];
  return {
    incomeTotal: Number(income),
    expenseTotal: Number(expense),
    netTotal: Number(decimalSum([income, negate(expense)])),
    total: filtered.length,
    transactions: [...filtered]
      .sort(
        (a, b) =>
          String(b.date).localeCompare(String(a.date)) ||
          String(b.id).localeCompare(String(a.id)),
      )
      .slice(offset, offset + limit),
    sources: names.map((name) => ({
      name,
      net: decimalSum(
        rows
          .filter((r) => r.account_destination === name)
          .map((r) =>
            isIncome(r) ? r.amount : isExpense(r) ? negate(r.amount) : "0",
          ),
      ),
    })),
  };
}

export async function availableYears(rest: Rest) {
  const years = new Set<number>([
    Number(
      new Intl.DateTimeFormat("en", {
        timeZone: "Africa/Cairo",
        year: "numeric",
      }).format(new Date()),
    ),
  ]);
  const { rows } = await query(
    "select distinct year from monthly_periods union select distinct extract(year from txn_date)::int as year from customer_account_transactions",
  );
  for (const row of rows) if (row.year) years.add(Number(row.year));
  const periodSchema=await query("select to_regclass('public.financial_periods') is not null as ready");
  if(periodSchema.rows[0]?.ready){
    const opened=await query('select distinct extract(year from from_date)::int as year from financial_periods');
    for(const row of opened.rows)if(row.year)years.add(Number(row.year));
  }
  // Two indexed boundary reads establish the historical range without loading history.
  for (const direction of ["asc", "desc"]) {
    const rows = await rest<Row[]>(
      `transactions?select=date&date=not.is.null&order=date.${direction}&limit=1`,
    );
    if (rows[0]?.date) years.add(Number(rows[0].date.slice(0, 4)));
  }
  const min = Math.min(...years),
    max = Math.max(...years);
  if (max - min > 150) throw new Error("Invalid accounting year range");
  return Array.from({ length: max - min + 1 }, (_, i) => min + i).reverse();
}

// Reuse only in-flight reads: no cross-request stale financial cache or polling.
const pending = new Map<string, Promise<Row[]>>();
export function readFinancialPeriod(rest: Rest, from: string, to: string) {
  const key = `${from}:${to}`;
  let promise = pending.get(key);
  if (!promise) {
    promise = financialRows(rest, from, to);
    pending.set(key, promise);
    void promise
      .finally(() => {
        if (pending.get(key) === promise) pending.delete(key);
      })
      .catch(() => undefined);
  }
  return promise;
}

export function invalidateFinancialReads() {
  pending.clear();
}
