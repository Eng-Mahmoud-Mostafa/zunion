// Explicitly read-only. Provide secrets through the process environment, never
// command-line values. Output goes outside the checkout, not into Git/artifacts.
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
const require = createRequire(import.meta.url),
  { Client } = require("../backend/node_modules/pg");
const destination = process.argv[2];
if (
  process.env.ZUNION_TARGET_ENV !== "production" ||
  !destination ||
  !path.isAbsolute(destination)
)
  throw Error(
    "Requires ZUNION_TARGET_ENV=production and an absolute private output directory.",
  );
const root = path.resolve(process.cwd()),
  output = path.resolve(destination);
if (output === root || output.startsWith(root + path.sep))
  throw Error("Private inventory must be outside the repository.");
const databaseUrl = process.env.DATABASE_URL,
  supabaseUrl = process.env.SUPABASE_URL,
  anon = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
if (
  !databaseUrl ||
  !supabaseUrl ||
  !anon ||
  [databaseUrl, supabaseUrl, anon].some((v) => v === "[SENSITIVE]")
)
  throw Error(
    "Actual protected database credentials and public REST target are required; redacted exports cannot verify production.",
  );
const client = new Client({
  connectionString: databaseUrl,
  connectionTimeoutMillis: 10000,
  ssl: { rejectUnauthorized: true },
});
const names = [
  "transactions",
  "orders",
  "order_items",
  "customers",
  "customer_accounts",
  "customer_account_transactions",
  "customer_account_periods",
  "customer_account_transfers",
  "monthly_periods",
  "expenses",
  "incomes",
  "roles",
  "users",
  "users_profile",
  "suppliers",
  "payment_sources",
  "financial_periods",
  "financial_period_transfers",
];
let began = false;
try {
  await client.connect();
  await client.query("begin isolation level repeatable read read only");
  began = true;
  await client.query("set local statement_timeout='30s'");
  const relations = (
    await client.query(
      `select c.oid,c.relname,c.relkind,c.relrowsecurity,c.relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and (c.relname=any($1) or c.relkind in ('v','m'))`,
      [names],
    )
  ).rows;
  const policies = (
    await client.query("select * from pg_policies where schemaname='public'")
  ).rows;
  const grants = (
    await client.query(
      "select table_name,grantee,privilege_type from information_schema.role_table_grants where table_schema='public' and grantee in ('anon','authenticated','PUBLIC')",
    )
  ).rows;
  const columnGrants = (
    await client.query(
      "select table_name,column_name,grantee,privilege_type from information_schema.column_privileges where table_schema='public' and grantee in ('anon','authenticated','PUBLIC')",
    )
  ).rows;
  const routines = (
    await client.query(
      `select p.proname,p.prosecdef,pg_get_function_identity_arguments(p.oid) as arguments,p.proacl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef`,
    )
  ).rows;
  const inherited = (
    await client.query(
      `select pg_get_userbyid(roleid) as parent_role,pg_get_userbyid(member) as member_role from pg_auth_members`,
    )
  ).rows;
  const financialFingerprints = [];
  for (const r of relations.filter(
    (r) =>
      r.relkind === "r" &&
      [
        "transactions",
        "expenses",
        "incomes",
        "monthly_periods",
        "customer_account_transactions",
        "customer_account_periods",
        "customer_account_transfers",
      ].includes(r.relname),
  )) {
    const table = '"' + r.relname.replaceAll('"', '""') + '"';
    const result = await client.query(
      `select count(*)::text as count,md5(coalesce(string_agg(md5(row_to_json(t)::text),'' order by t.id::text),'')) as fingerprint from public.${table} t`,
    );
    financialFingerprints.push({ table: r.relname, ...result.rows[0] });
  }
  await client.query("commit");
  began = false;
  const anonymous = [];
  for (const table of names) {
    const r = await fetch(`${supabaseUrl}/rest/v1/${table}?select=id&limit=1`, {
      headers: { apikey: anon },
      signal: AbortSignal.timeout(15000),
    });
    const data = await r.json().catch(() => null);
    anonymous.push({
      table,
      status: r.status,
      returnedRows: Array.isArray(data) ? data.length : null,
      denied: r.status === 401 || r.status === 403,
    });
  }
  await mkdir(output, { recursive: true });
  const file = path.join(output, `finance-audit-${Date.now()}.json`);
  await writeFile(
    file,
    JSON.stringify(
      {
        readOnly: true,
        createdAt: new Date().toISOString(),
        targets: {
          databaseHost: new URL(databaseUrl).hostname,
          restHost: new URL(supabaseUrl).hostname,
        },
        relations,
        policies,
        grants,
        columnGrants,
        routines,
        inherited,
        financialFingerprints,
        anonymous,
        limitations: [
          "Review views/routines/inherited grants individually. Empty successful reads are not proof of privilege rejection.",
          "Run permission-store comparison separately before choosing/migrating authority.",
          "Compare financial fingerprints before and after the reviewed migration; this tool performs no migration.",
        ],
      },
      null,
      2,
    ),
    { flag: "wx", mode: 0o600 },
  );
  console.log(
    "Read-only production financial inventory written outside checkout. No financial data or permissions changed.",
  );
  if (anonymous.some((r) => r.returnedRows > 0)) {
    console.error(
      "FAILED: anonymous financial/business records readable. Do not deploy.",
    );
    process.exitCode = 1;
  }
} catch (error) {
  if (began) await client.query("rollback").catch(() => {});
  console.error(
    "Production financial verification incomplete; no migrations or financial writes performed.",
    error.code || "access/network failure",
  );
  process.exitCode = 1;
} finally {
  await client.end();
}
