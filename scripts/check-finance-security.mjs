// Isolated HTTP, database, RLS and client tests. Never loads production secrets
// or executes production boot. All users and transactions below exist in memory.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
const require = createRequire(import.meta.url),
  { build } = require("../backend/node_modules/esbuild");
Object.assign(process.env, {
  NODE_ENV: "production",
  SUPABASE_URL: "https://finance-isolated.invalid",
  SUPABASE_SERVICE_ROLE_KEY: "isolated-server-key",
  COOKIE_SECRET: "isolated-cookie-secret-at-least-32-characters",
  FINANCE_MAINTENANCE_ENABLED: "true",
  FINANCE_MAINTENANCE_VERSION: "test-v1",
});
const secret = crypto.randomBytes(20).toString("base64url"),
  salt = crypto.randomBytes(16).toString("hex");
process.env.FINANCE_MAINTENANCE_VERIFIER = `scrypt:${salt}:${crypto.scryptSync(secret, salt, 32).toString("hex")}`;
const db = new PGlite();
let failDatabase = false,
  failRest = false,
  failTransactions = false,
  loseInsertResponse = false,
  failSupplierSource = false;
const rows = new Map();
const profile = {
  email: "finance@test.invalid",
  username: "finance",
  role: "FinanceTest",
  is_active: true,
  token_version: 0,
  permission_overrides: { allow: [], deny: [] },
};
const role = {
  name: "FinanceTest",
  status: "active",
  permissions: [
    "dailyAccounts.view",
    "expenses.view",
    "expenses.create",
    "revenues.view",
    "revenues.create",
    "roles.edit",
  ],
};
const pgRole = {
  name: "FinanceTest",
  status: "active",
  permissions: ["dailyAccounts.view", "expenses.create"],
};
const originalFetch = globalThis.fetch;
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
globalThis.fetch = async (input, init = {}) => {
  const url = String(input);
  if (!url.startsWith(process.env.SUPABASE_URL))
    return originalFetch(input, init);
  if (failRest) throw Error("injected authority outage");
  const u = new URL(url),
    table = u.pathname.split("/").at(-1);
  if (table === "users_profile")
    return json(
      u.searchParams.get("email") === `eq.${profile.email}` ||
        !u.searchParams.has("email")
        ? [profile]
        : [],
    );
  if (table === "roles" && u.searchParams.get("status") === "eq.active")
    return json([]);
  if (table === "roles") {
    if (init.method === "PATCH") {
      Object.assign(role, JSON.parse(init.body));
      return json([role]);
    }
    return json([role]);
  }
  if (table === "suppliers") {
    if (failSupplierSource)
      return json({ message: "missing supplier source" }, 503);
    const id = "99999999-9999-4999-8999-999999999999";
    return json(
      !u.searchParams.has("id") || u.searchParams.get("id") === "eq." + id
        ? [{ id, name: "Isolated supplier" }]
        : [],
    );
  }
  if (table === "transactions") {
    if (failTransactions)
      return json({ message: "injected persistence outage" }, 503);
    if (init.method === "POST") {
      const row = JSON.parse(init.body)[0];
      if (rows.has(row.id)) return json({ code: "23505" }, 409);
      rows.set(row.id, { ...row, created_at: new Date().toISOString() });
      if (loseInsertResponse) {
        (loseInsertResponse = false), (failSupplierSource = false);
        throw Error("injected lost response after commit");
      }
      return json([rows.get(row.id)], 201);
    }
    const id = u.searchParams.get("id")?.slice(3);
    if (id) return json(rows.has(id) ? [rows.get(id)] : []);
    const range = u.searchParams.getAll("date");
    const from = range.find((x) => x.startsWith("gte."))?.slice(4),
      to = range.find((x) => x.startsWith("lt."))?.slice(3);
    return json(
      [...rows.values()]
        .filter(
          (r) =>
            (!from || r.date >= from) &&
            (!to || r.date < to) &&
            (!u.searchParams.has("supplier_id") ||
              r.supplier_id === u.searchParams.get("supplier_id").slice(3)),
        )
        .slice(
          Number(u.searchParams.get("offset") || 0),
          Number(u.searchParams.get("offset") || 0) +
            Number(u.searchParams.get("limit") || 500),
        ),
    );
  }
  throw Error("Unexpected isolated REST " + table);
};
globalThis.__financeQuery = async (sql, params = []) => {
  if (failDatabase) throw Error("injected database outage");
  if (
    sql.includes("select name, permissions from roles where status = 'active'")
  )
    return { rows: [], rowCount: 0 };
  if (sql.includes("from users_profile p left join users"))
    return { rows: [], rowCount: 0 };
  if (sql.includes("insert into audit_logs")) return { rows: [], rowCount: 1 };
  const r = await db.query(sql, params);
  return { rows: r.rows, rowCount: r.affectedRows ?? 0 };
};
globalThis.__financeTx = (fn) =>
  db.transaction((client) =>
    fn({
      query: async (sql, params = []) => {
        if (failDatabase) throw Error("injected transaction outage");
        const r = await client.query(sql, params);
        return { rows: r.rows, rowCount: r.affectedRows ?? 0 };
      },
    }),
  );
let source = readFileSync("backend/src/server.ts", "utf8").replace(
  "void start();",
  "export {app,signAppSession,makeSession,decimalSum,summarizeRows,financeRange};",
);
assert.ok(
  source.includes(
    "export {app,signAppSession,makeSession,decimalSum,summarizeRows,financeRange};",
  ),
);
const bundle = await build({
  stdin: {
    contents: source,
    resolveDir: path.resolve("backend/src"),
    loader: "ts",
  },
  bundle: true,
  platform: "node",
  format: "cjs",
  write: false,
  packages: "external",
  logLevel: "error",
  plugins: [
    {
      name: "isolated-db",
      setup(b) {
        b.onResolve({ filter: /\/db\.js$/ }, () => ({
          path: "db",
          namespace: "test",
        }));
        b.onLoad({ filter: /.*/, namespace: "test" }, () => ({
          contents:
            "export const query=(...a)=>globalThis.__financeQuery(...a);export const tx=(...a)=>globalThis.__financeTx(...a);export const databaseAvailable=()=>false;",
        }));
      },
    },
  ],
});
const testFile = path.resolve(
  "backend/node_modules/.finance-security-test.cjs",
);
writeFileSync(testFile, bundle.outputFiles[0].text);
let server;
try {
  await db.exec(
    `create role anon; create role authenticated; create table revoked_app_sessions(session_id text primary key,expires_at timestamptz);`,
  );
  const maintenance = readFileSync(
    "backend/src/financeMaintenance.ts",
    "utf8",
  ).match(/export const MAINTENANCE_DDL = `([\s\S]*?)`;/)[1];
  await db.exec(maintenance);
  const {
    app,
    signAppSession,
    makeSession,
    decimalSum,
    summarizeRows,
    financeRange,
  } = require(testFile);
  assert.equal(decimalSum(["0.1", "0.2"]), "0.30");
  const summary = summarizeRows([
    {
      id: "1",
      transaction_type: "income",
      amount: "0.1",
      account_destination: "real",
    },
    {
      id: "2",
      transaction_type: "income",
      amount: "0.2",
      account_destination: "real",
    },
    {
      id: "3",
      transaction_type: "expense",
      amount: "0.1",
      account_destination: "real",
    },
    {
      id: "transfer",
      transaction_type: "transfer_in",
      amount: "999",
      account_destination: "real",
    },
  ]);
  assert.equal(summary.netTotal, 0.2);
  assert.equal(summary.sources[0].net, "0.20");
  assert.throws(() => financeRange("2026-02-30", "2026-03-01"));
  assert.throws(() => financeRange("2025-01-01", "2026-12-01"));
  await db.exec(
    `create table customers(id uuid primary key,name text);create table customer_account_transactions(id uuid primary key,customer_id uuid,txn_date date,entry_type text,description text,credit numeric,order_id uuid,created_at timestamptz);create table monthly_periods(year int,month int);`,
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const session = {
    sessionId: crypto.randomUUID(),
    email: profile.email,
    username: profile.username,
    role: profile.role,
    permissions: [...role.permissions],
    tokenVersion: 0,
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
  };
  const cookie = "zunion_app_session=" + signAppSession(session);
  const request = (url, body, withCookie = cookie) =>
    originalFetch(base + url, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "Content-Type": "application/json",
        ...(withCookie ? { Cookie: withCookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const endpoint = "/api/finance/transactions";
  const input = {
    client_key: crypto.randomUUID(),
    transaction_type: "expense",
    date: "2026-11-12",
    description: "Isolated test",
    amount: 0.3,
    expense_type: "اختبار",
    account_destination: "Isolated account",
  };
  assert.equal((await request(endpoint, input, "")).status, 401);
  profile.permission_overrides.deny = ["dailyAccounts.view"];
  assert.equal(
    (await request("/api/finance/maintenance/unlock", { password: secret }))
      .status,
    403,
    "password cannot grant module permission",
  );
  profile.permission_overrides.deny = [];
  assert.equal(
    (await request(endpoint, input)).status,
    423,
    "direct API remains locked",
  );
  assert.equal(
    (await request("/finance/transactions", input)).status,
    423,
    "legacy route alias cannot bypass maintenance",
  );
  let r = await request("/api/finance/maintenance");
  assert.equal(r.status, 200);
  assert.equal((await r.json()).unlocked, false);
  assert.equal(
    (
      await request("/api/finance/maintenance/unlock", {
        password: "incorrect",
      })
    ).status,
    403,
  );
  r = await request("/api/finance/maintenance/unlock", { password: secret });
  assert.equal(r.status, 200, await r.clone().text());
  const unlockCookie = r.headers.get("set-cookie").split(";")[0];
  assert.ok(r.headers.get("set-cookie").includes("HttpOnly"));
  assert.ok(r.headers.get("set-cookie").includes("Secure"));
  assert.ok(r.headers.get("set-cookie").includes("SameSite=Strict"));
  const unlocked = cookie + "; " + unlockCookie;
  assert.equal(
    (await request(endpoint, { ...input, amount: 0 }, unlocked)).status,
    400,
  );
  assert.equal(
    (await request(endpoint, { ...input, date: "2026-02-30" }, unlocked))
      .status,
    400,
  );
  assert.equal(
    (await request(endpoint, { ...input, amount: 1.234 }, unlocked)).status,
    400,
  );
  assert.equal(
    (
      await request(
        endpoint,
        { ...input, transaction_type: "transfer" },
        unlocked,
      )
    ).status,
    400,
  );
  r = await request(endpoint, input, unlocked);
  assert.equal(r.status, 201, await r.clone().text());
  const saved = (await r.json()).transaction;
  const retries = await Promise.all(
    Array.from({ length: 4 }, () => request(endpoint, input, unlocked)),
  );
  assert.ok(retries.every((r) => r.status === 201));
  assert.equal(rows.size, 1, "concurrent retries do not duplicate");
  r = await request(endpoint, { ...input, amount: 0.31 }, unlocked);
  assert.equal(r.status, 409, "same key cannot silently change money");
  failTransactions = true;
  const beforeFailure = rows.size;
  assert.equal(
    (
      await request(
        endpoint,
        { ...input, client_key: crypto.randomUUID() },
        unlocked,
      )
    ).status,
    503,
  );
  assert.equal(rows.size, beforeFailure);
  failTransactions = false;
  loseInsertResponse = true;
  assert.equal(
    (
      await request(
        endpoint,
        { ...input, client_key: crypto.randomUUID() },
        unlocked,
      )
    ).status,
    201,
    "lost response resolved by reading deterministic record",
  );
  assert.equal(rows.size, 2);
  const scoped = await request(
    endpoint + "?from=2026-11-01&to=2026-12-01&limit=1&offset=1",
    undefined,
    unlocked,
  );
  assert.equal(scoped.status, 200, await scoped.clone().text());
  const monthly = await scoped.json();
  assert.equal(monthly.expenseTotal, 0.6);
  assert.equal(monthly.transactions.length, 1);
  const empty = await request(
    endpoint + "?from=2026-12-01&to=2027-01-01",
    undefined,
    unlocked,
  );
  assert.equal((await empty.json()).netTotal, 0);
  profile.permission_overrides.deny = ["expenses.create"];
  assert.equal(
    (
      await request(
        endpoint,
        { ...input, client_key: crypto.randomUUID() },
        unlocked,
      )
    ).status,
    403,
    "fresh user deny beats old signed allow",
  );
  profile.permission_overrides.deny = [];
  const revoke = await originalFetch(
    base + "/api/roles/22222222-2222-4222-8222-222222222222",
    {
      method: "PATCH",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ permissions: [] }),
    },
  );
  assert.equal(revoke.status, 200, await revoke.text());
  assert.deepEqual(role.permissions, []);
  assert.equal(
    (await request(endpoint, input, unlocked)).status,
    403,
    "editor authority revoke immediately rejects stale cookie",
  );
  assert.deepEqual(
    (await makeSession(profile)).session.permissions,
    [],
    "new sessions use editor authority, ignoring different PostgreSQL grants",
  );
  assert.ok(
    pgRole.permissions.includes("dailyAccounts.view"),
    "test deliberately retains conflicting old local grants",
  );
  role.permissions = [...session.permissions];
  profile.is_active = false;
  assert.equal((await request(endpoint, input, unlocked)).status, 401);
  profile.is_active = true;
  failRest = true;
  assert.equal(
    (await request(endpoint, input, unlocked)).status,
    503,
    "authority outage fails closed",
  );
  failRest = false;
  failDatabase = true;
  assert.equal(
    (await request(endpoint, input, unlocked)).status,
    503,
    "database failure cannot confirm save",
  );
  failDatabase = false;
  const otherSession = { ...session, sessionId: crypto.randomUUID() };
  assert.equal(
    (
      await request(
        endpoint,
        input,
        "zunion_app_session=" +
          signAppSession(otherSession) +
          "; " +
          unlockCookie,
      )
    ).status,
    423,
    "unlock is bound to login session",
  );
  await db.exec(
    "update finance_maintenance_unlocks set expires_at=now()-interval '1 minute'",
  );
  assert.equal(
    (await request(endpoint, input, unlocked)).status,
    423,
    "expired unlock rejected by server",
  );
  await db.exec("delete from finance_maintenance_attempts");
  for (let i = 0; i < 5; i++)
    assert.equal(
      (await request("/api/finance/maintenance/unlock", { password: "wrong" }))
        .status,
      403,
    );
  assert.equal(
    (await request("/api/finance/maintenance/unlock", { password: secret }))
      .status,
    429,
    "rate limit also blocks correct guesses after limit",
  );
  process.env.FINANCE_MAINTENANCE_ENABLED = "false";
  r = await request("/api/finance/maintenance");
  assert.equal((await r.json()).unlocked, true);
  assert.equal(
    (await request(endpoint, input)).status,
    201,
    "disabled gate preserves normal authorized save/retry",
  );
  process.env.FINANCE_MAINTENANCE_ENABLED = "true";
  assert.equal(
    (await request(endpoint, input, unlocked)).status,
    423,
    "disable/reenable invalidates unlock generation",
  );
  assert.equal(rows.size, 2);
  process.env.FINANCE_MAINTENANCE_ENABLED = "false";
  const supplierId = "99999999-9999-4999-8999-999999999999";
  assert.equal(
    (await request("/api/finance/suppliers", undefined, "")).status,
    401,
  );
  const listed = await request("/api/finance/suppliers");
  assert.equal((await listed.json()).suppliers[0].id, supplierId);
  const supplierPayment = {
    ...input,
    client_key: crypto.randomUUID(),
    supplier_id: supplierId,
    amount: 7.25,
  };
  const posted = await request(endpoint, supplierPayment);
  assert.equal(posted.status, 201, await posted.clone().text());
  const supplierRow = (await posted.json()).transaction;
  assert.equal(supplierRow.supplier_id, supplierId);
  const ledger = await request(
    `/api/finance/suppliers/${supplierId}/ledger?from=2026-11-01&to=2026-12-01`,
  );
  assert.equal(ledger.status, 200, await ledger.clone().text());
  const supplierLedger = await ledger.json();
  assert.equal(supplierLedger.transactions.length, 1);
  assert.equal(supplierLedger.expenseTotal, 7.25);
  assert.equal(supplierLedger.incomeTotal, 0);
  failSupplierSource = true;
  const oldSize = rows.size;
  assert.equal(
    (
      await request(endpoint, {
        ...supplierPayment,
        client_key: crypto.randomUUID(),
      })
    ).status,
    503,
  );
  assert.equal(
    rows.size,
    oldSize,
    "missing supplier source cannot produce unassigned save",
  );
  assert.equal((await request("/api/finance/suppliers")).status, 503);
  failSupplierSource = false;
  rows.delete(supplierRow.id);
  // Actual PostgreSQL ACL behavior and preservation/rollback, using the checked-in migration.
  await db.exec(
    `create table transactions(id integer primary key,amount numeric,date date);insert into transactions(id,amount) values(1,17.25);alter table transactions enable row level security;create policy public_finance on transactions for select to anon using(true);grant usage on schema public to anon,authenticated;grant select on transactions to anon;grant select(amount) on transactions to authenticated;`,
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/20261128_finance_server_only.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/20261128_finance_server_only.sql",
      "utf8",
    ),
  );
  for (const name of ["anon", "authenticated"]) {
    await db.exec(`set role ${name}`);
    await assert.rejects(
      () => db.query("select amount from transactions"),
      /permission denied/,
    );
    await db.exec("reset role");
  }
  assert.equal(
    (await db.query("select amount::text from transactions")).rows[0].amount,
    "17.25",
    "existing financial record preserved",
  );
  await db.exec(
    readFileSync("supabase/rollback_finance_server_only.sql", "utf8"),
  );
  await db.exec("set role anon");
  assert.equal(
    (await db.query("select amount::text from transactions")).rows[0].amount,
    "17.25",
    "rollback restores original grants",
  );
  await db.exec("reset role");
  console.log(
    "PASS: isolated HTTP authorization, stale-cookie revocation, save validation/persistence/idempotency, failures, maintenance expiry/rate limits/generation, real PostgreSQL RLS rejection, repeatable migration and rollback; zero production writes.",
  );
} finally {
  if (server) await new Promise((r) => server.close(r));
  globalThis.fetch = originalFetch;
  unlinkSync(testFile);
  await db.close();
}
