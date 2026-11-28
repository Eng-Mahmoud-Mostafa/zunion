import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url),
  { build } = require("../backend/node_modules/esbuild");
let writes = 0,
  events = 0;
const realFetch = globalThis.fetch,
  realWindow = globalThis.window,
  realStorage = globalThis.localStorage;
globalThis.window = {
  dispatchEvent: () => {
    events++;
  },
};
globalThis.localStorage = {
  getItem: () => null,
  setItem: () => {
    writes++;
  },
  removeItem: () => {
    writes++;
  },
};
const bundle = await build({
  entryPoints: ["src/services/statsService.ts"],
  bundle: true,
  platform: "browser",
  format: "esm",
  write: false,
  define: { "import.meta.env": "{}" },
});
const { createTransaction, getMonthlyFinancialStats } = await import(
  "data:text/javascript;base64," +
    Buffer.from(bundle.outputFiles[0].text).toString("base64")
);
const input = {
  client_key: "11111111-1111-4111-8111-111111111111",
  transaction_type: "expense",
  date: "2026-11-12",
  description: "test",
  amount: 1.25,
  expense_type: "test",
  account_destination: "test",
};
try {
  for (const status of [400, 401, 403, 409, 429, 500, 503]) {
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ error: "injected failure" }), { status });
    await assert.rejects(() => createTransaction(input), /injected failure/);
  }
  globalThis.fetch = async () => {
    throw Error("network interruption");
  };
  await assert.rejects(() => createTransaction(input), /network interruption/);
  globalThis.fetch = async () => new Response("{}", { status: 201 });
  await assert.rejects(() => createTransaction(input), /لم يؤكد/);
  assert.equal(events, 0);
  assert.equal(writes, 0, "failed saves never mutate balances/storage");
  globalThis.fetch = async (url, init) => {
    assert.equal(JSON.parse(init.body).client_key, input.client_key);
    return new Response(
      JSON.stringify({ transaction: { ...input, id: "persisted" } }),
      { status: 201 },
    );
  };
  assert.equal((await createTransaction(input)).id, "persisted");
  assert.equal(events, 1);
  assert.equal(writes, 0);
  globalThis.fetch = async (url) => {
    assert.ok(url.includes("from=2026-11-01"));
    assert.ok(url.includes("to=2026-12-01"));
    assert.ok(url.includes("offset=100"));
    return new Response(
      JSON.stringify({
        transactions: [],
        incomeTotal: 0,
        expenseTotal: 0,
        netTotal: 0,
        total: 0,
        sources: [],
      }),
      { status: 200 },
    );
  };
  assert.equal(
    (await getMonthlyFinancialStats(11, 2026, "", 100)).incomeTotal,
    0,
  );
  console.log(
    "PASS client validation of persistence confirmation; database/auth/permission/network errors never become local financial records; balances invalidate only after success; period/page parameters.",
  );
} finally {
  globalThis.fetch = realFetch;
  globalThis.window = realWindow;
  if (realStorage) globalThis.localStorage = realStorage;
  else delete globalThis.localStorage;
}
