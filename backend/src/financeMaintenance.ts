import crypto from "node:crypto";
import { promisify } from "node:util";
import type { Request, Response, NextFunction } from "express";
import { config } from "./config.js";
import { query, tx } from "./db.js";
import { sessionIdentity } from "./sessionRevocation.js";
import type { AppSession } from "./security.js";

const scrypt = promisify(crypto.scrypt);
const cookieName = "zunion_finance_unlock";
export const MAINTENANCE_DDL = `
create table if not exists finance_maintenance_state (
 id integer primary key check(id=1), fingerprint text not null, generation uuid not null default gen_random_uuid()
);
create table if not exists finance_maintenance_unlocks (
 token_hash text primary key, session_id text not null, generation uuid not null, expires_at timestamptz not null
);
create index if not exists finance_unlock_expiry on finance_maintenance_unlocks(expires_at);
create table if not exists finance_maintenance_attempts (
 key text primary key, window_start timestamptz not null, attempts integer not null
);
alter table finance_maintenance_state enable row level security;
alter table finance_maintenance_unlocks enable row level security;
alter table finance_maintenance_attempts enable row level security;
do $$ declare g record; begin
 for g in select distinct c.relname,a.grantee from pg_class c join pg_namespace n on n.oid=c.relnamespace cross join lateral aclexplode(c.relacl) a
 where n.nspname='public' and c.relname in ('finance_maintenance_state','finance_maintenance_unlocks','finance_maintenance_attempts') and (a.grantee=0 or pg_get_userbyid(a.grantee) in ('anon','authenticated')) loop
 execute format('revoke all on public.%I from %s',g.relname,case when g.grantee=0 then 'PUBLIC' else quote_ident(pg_get_userbyid(g.grantee)) end);
 end loop;
end $$;`;
const digest = (s: string) =>
  crypto.createHmac("sha256", config.cookieSecret).update(s).digest("hex");
export const maintenanceEnabled = () =>
  process.env.FINANCE_MAINTENANCE_ENABLED !== "false";

async function generation() {
  const fingerprint = digest(
    JSON.stringify([
      maintenanceEnabled(),
      process.env.FINANCE_MAINTENANCE_VERIFIER,
      process.env.FINANCE_MAINTENANCE_VERSION,
      process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_URL,
    ]),
  );
  const { rows } = await query(
    `insert into finance_maintenance_state(id,fingerprint) values(1,$1)
 on conflict(id) do update set fingerprint=excluded.fingerprint,
 generation=case when finance_maintenance_state.fingerprint=excluded.fingerprint then finance_maintenance_state.generation else gen_random_uuid() end returning generation`,
    [fingerprint],
  );
  return rows[0].generation as string;
}
export async function maintenanceStatus(req: Request) {
  const epoch = await generation();
  if (!maintenanceEnabled())
    return { enabled: false, unlocked: true, expiresAt: null };
  const session = req.authorizedSession;
  if (!session) return { enabled: true, unlocked: false, expiresAt: null };
  const token = req.cookies?.[cookieName];
  const { rows } =
    typeof token === "string"
      ? await query(
          `select expires_at from finance_maintenance_unlocks
 where token_hash=$1 and session_id=$2 and generation=$3 and expires_at>now()`,
          [digest(token), sessionIdentity(session), epoch],
        )
      : { rows: [] };
  return {
    enabled: true,
    unlocked: rows.length > 0,
    expiresAt: rows[0]?.expires_at ?? null,
  };
}
export async function requireMaintenance(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const state = await maintenanceStatus(req);
    if (!state.unlocked)
      return res
        .status(423)
        .json({
          code: "FINANCE_MAINTENANCE_LOCKED",
          message: "كلمة مرور الصيانة",
        });
    next();
  } catch {
    res.status(503).json({ message: "تعذر التحقق من قفل الصيانة" });
  }
}

export async function verifyMaintenancePassword(
  password: unknown,
  verifier = process.env.FINANCE_MAINTENANCE_VERIFIER,
) {
  const parts = verifier?.split(":");
  if (
    !parts ||
    parts.length !== 3 ||
    parts[0] !== "scrypt" ||
    !/^[a-f0-9]{32}$/.test(parts[1]) ||
    !/^[a-f0-9]{64}$/.test(parts[2])
  )
    throw new Error("Maintenance verifier is not configured");
  if (typeof password !== "string" || password.length > 128) return false;
  const actual = (await scrypt(password, parts[1], 32)) as Buffer;
  return crypto.timingSafeEqual(actual, Buffer.from(parts[2], "hex"));
}

export async function unlockMaintenance(req: Request, res: Response) {
  try {
    const session = req.authorizedSession as AppSession;
    const epoch = await generation();
    if (!maintenanceEnabled())
      return res.json({ enabled: false, unlocked: true });
    // Atomic shared counters work across Vercel instances and concurrent attempts.
    const limited = await tx(async (client) => {
      for (const key of [
        digest(`user:${session.email}`),
        digest(`ip:${req.ip ?? req.socket.remoteAddress}`),
      ]) {
        const { rows } = await client.query(
          `insert into finance_maintenance_attempts(key,window_start,attempts) values($1,now(),1)
    on conflict(key) do update set attempts=case when finance_maintenance_attempts.window_start<now()-interval '15 minutes' then 1 else finance_maintenance_attempts.attempts+1 end,
    window_start=case when finance_maintenance_attempts.window_start<now()-interval '15 minutes' then now() else finance_maintenance_attempts.window_start end returning attempts`,
          [key],
        );
        if (
          rows[0].attempts > (key === digest(`user:${session.email}`) ? 5 : 30)
        )
          return true;
      }
      return false;
    });
    if (limited) {
      res.set("Retry-After", "900");
      return res
        .status(429)
        .json({ message: "محاولات كثيرة. حاول بعد 15 دقيقة" });
    }
    if (!(await verifyMaintenancePassword(req.body?.password)))
      return res.status(403).json({ message: "كلمة المرور غير صحيحة" });
    const token = crypto.randomBytes(32).toString("base64url");
    const expiresAt = new Date(
      Math.min(
        Date.now() + 15 * 60 * 1000,
        new Date(session.expiresAt!).getTime(),
      ),
    );
    await query(
      "insert into finance_maintenance_unlocks(token_hash,session_id,generation,expires_at) values($1,$2,$3,$4)",
      [digest(token), sessionIdentity(session), epoch, expiresAt],
    );
    res.cookie(cookieName, token, {
      httpOnly: true,
      secure: config.nodeEnv === "production",
      sameSite: "strict",
      path: "/api",
      maxAge: expiresAt.getTime() - Date.now(),
    });
    return res.json({ enabled: true, unlocked: true, expiresAt });
  } catch {
    return res.status(503).json({ message: "تعذر التحقق من قفل الصيانة" });
  }
}
