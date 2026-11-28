import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { databaseConnectionOptions } from "../backend/src/databaseConnection.js";

const require = createRequire(import.meta.url);
const { Client } = require("../backend/node_modules/pg");
const base = "postgresql://tester:test@localhost:5432/test";
for (const suffix of ["", "?sslmode=require", "?sslmode=prefer", "?ssl=true", "?sslmode=verify-full&uselibpqcompat=true"]) {
  const options = databaseConnectionOptions(base + suffix, false, { NODE_ENV: "production", DATABASE_SSL_CA: "test-ca" });
  // Exercise pg's real URL parser: SSL URL options must not replace the CA/verification.
  const client = new Client(options);
  assert.equal(client.connectionParameters.ssl.rejectUnauthorized, true);
  assert.equal(client.connectionParameters.ssl.ca, "test-ca");
}
for (const suffix of ["?sslmode=disable", "?sslmode=no-verify"]) {
  assert.throws(() => databaseConnectionOptions(base + suffix, false, { VERCEL: "1" }), /verified TLS/);
}
assert.equal(databaseConnectionOptions(base, false, { NODE_ENV: "development" }).ssl, false);
assert.equal((databaseConnectionOptions(base, true, { DATABASE_SSL_CA: "line1\\nline2" }).ssl as {ca:string}).ca, "line1\nline2");
assert.throws(() => databaseConnectionOptions(base, true, { DATABASE_SSL_CA_FILE: "missing-official-ca.crt" }));
console.log("Database TLS: verified production transport, URL override prevention, CA binding and local development passed.");
