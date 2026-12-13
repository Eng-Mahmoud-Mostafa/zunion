import { readFileSync } from "node:fs";
import type { PoolConfig } from "pg";

// pg connection-string SSL parameters otherwise override the explicit TLS object.
export function databaseConnectionOptions(connectionString: string, tlsRequested: boolean, env = process.env): PoolConfig {
  const url = new URL(connectionString);
  const production = env.NODE_ENV === "production" || Boolean(env.VERCEL);
  const mode = url.searchParams.get("sslmode") ?? env.PGSSLMODE;
  if (production && (mode === "disable" || mode === "no-verify")) {
    throw new Error("Production database connections require verified TLS");
  }
  const ssl = production || tlsRequested || (Boolean(mode) && mode !== "disable") || url.searchParams.get("ssl") === "true";
  for (const key of ["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert", "uselibpqcompat"]) url.searchParams.delete(key);
  // Supabase signs with its own root. Scoped to its hosts so the setting cannot
  // break verification of any other provider.
  const supabaseCa = url.hostname.endsWith(".supabase.com") ? env.ZUNION_DATABASE_CA : undefined;
  const ca = supabaseCa?.replace(/\\n/g, "\n") || env.DATABASE_SSL_CA?.replace(/\\n/g, "\n") || (env.DATABASE_SSL_CA_FILE ? readFileSync(env.DATABASE_SSL_CA_FILE, "utf8") : undefined);
  return { connectionString: url.toString(), ssl: ssl ? { rejectUnauthorized: true, ...(ca ? { ca } : {}) } : false };
}
