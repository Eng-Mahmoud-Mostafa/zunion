import type { Request, Response, NextFunction } from "express";
import { config } from "./config.js";
import { query } from "./db.js";
import { effectivePermissions } from "./permissions.js";
import {
  appSessionLive,
  verifyAppSession,
  type AppSession,
} from "./security.js";

type Profile = {
  id?: string;
  email: string;
  username?: string;
  full_name?: string;
  role: string;
  is_active?: boolean;
  token_version?: number;
  permission_overrides?: { allow?: unknown; deny?: unknown };
};
type ConfiguredRole = { status: string; permissions: unknown };
async function rest<T>(resource: string): Promise<T[]> {
  const response = await fetch(`${config.supabaseUrl}/rest/v1/${resource}`, {
    headers: {
      apikey: config.supabaseServiceKey!,
      Authorization: `Bearer ${config.supabaseServiceKey}`,
    },
    signal: AbortSignal.timeout(10000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Authorization authority unavailable");
  return response.json() as Promise<T[]>;
}

export async function authorizationDirectory() {
  if (config.supabaseUrl && config.supabaseServiceKey) {
    const [profiles, roles] = await Promise.all([
      rest<Record<string, any>>(
        "users_profile?select=id,username,email,full_name,role,is_active,permission_overrides&is_active=eq.true",
      ),
      rest<{ name: string; permissions: unknown }>(
        "roles?select=name,permissions&status=eq.active",
      ),
    ]);
    return { profiles, roles };
  }
  const [profiles, roles] = await Promise.all([
    query(
      "select id,username,email,full_name,role,is_active,permission_overrides from users where is_active=true",
    ),
    query<{ name: string; permissions: unknown }>(
      "select name,permissions from roles where status='active'",
    ),
  ]);
  return { profiles: profiles.rows, roles: roles.rows };
}

// The role editor writes Supabase when configured. Resolve ALL capabilities from
// that exact authority; never union it with a stale PostgreSQL/default role.
export async function permissionsForProfile(profile: Profile) {
  const roles =
    config.supabaseUrl && config.supabaseServiceKey
      ? await rest<ConfiguredRole>(
          `roles?name=eq.${encodeURIComponent(profile.role)}&select=status,permissions&limit=1`,
        )
      : (
          await query<ConfiguredRole>(
            "select status, permissions from roles where name=$1",
            [profile.role],
          )
        ).rows;
  return effectivePermissions(profile, roles[0] ?? null);
}

export async function refreshAuthorization(
  session: AppSession,
): Promise<AppSession> {
  const profiles =
    session.authSource==='local'
      ? (await query<Profile>("select id,email,username,full_name,role,is_active,token_version,permission_overrides from users where id=$1 and email=$2 and password_hash is not null and password_salt is not null",[session.userId,session.email])).rows
      : config.supabaseUrl && config.supabaseServiceKey
      ? await rest<Profile>(
          `users_profile?email=eq.${encodeURIComponent(session.email ?? "")}&select=id,email,username,full_name,role,is_active,token_version,permission_overrides&limit=1`,
        )
      : (
          await query<Profile>(
            "select id,email,username,full_name,role,is_active,token_version,permission_overrides from users where email=$1",
            [session.email],
          )
        ).rows;
  const profile = profiles[0];
  if (
    !profile ||
    profile.is_active !== true ||
    Number(session.tokenVersion ?? 0) < Number(profile.token_version ?? 0)
  ) {
    throw Object.assign(new Error("انتهت الجلسة. سجل الدخول مرة أخرى"), {
      status: 401,
    });
  }
  let authority=profile;
  if(session.authSource==='local'&&config.supabaseUrl&&config.supabaseServiceKey){
    const matched=await rest<Profile>(`users_profile?email=eq.${encodeURIComponent(profile.email)}&select=id,email,username,full_name,role,is_active,permission_overrides&limit=1`);
    if(matched[0]){
      if(matched[0].is_active!==true)throw Object.assign(new Error('انتهت الجلسة. سجل الدخول مرة أخرى'),{status:401});
      authority=matched[0];
    }
  }
  return {
    ...session,
    authSource:session.authSource==='local'?'local':config.supabaseUrl&&config.supabaseServiceKey?'supabase':'local',
    userId: profile.id,
    role: authority.role,
    username: profile.username,
    fullName: profile.full_name,
    permissions: await permissionsForProfile(authority),
  };
}

declare global {
  namespace Express {
    interface Request {
      authorizedSession?: AppSession;
    }
  }
}

/** Fresh, request-scoped authorization also protects old signed cookies after a
 * role/override/deactivation change. No cache that could resurrect revoked grants. */
export async function authorizeSession(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const raw = req.cookies?.zunion_app_session;
  const session = typeof raw === "string" ? verifyAppSession(raw) : null;
  if (!appSessionLive(session) || req.sessionRevoked) return next();
  if (
    !req.path.startsWith("/api/") ||
    req.path === "/api/health" ||
    // The customer tracking page is public: a stale staff cookie must not block it.
    req.path === "/api/track" ||
    req.path.startsWith("/api/track/") ||
    ["/api/auth/logout", "/api/auth/login", "/api/auth/forgot-password", "/api/auth/verify-reset-code", "/api/auth/reset-password"].includes(req.path)
  )
    return next();
  try {
    req.authorizedSession = await refreshAuthorization(session);
    next();
  } catch (error) {
    const status = (error as { status?: number }).status === 401 ? 401 : 503;
    res
      .status(status)
      .json({
        message:
          status === 401
            ? "انتهت الجلسة. سجل الدخول مرة أخرى"
            : "تعذر التحقق من الصلاحيات. حاول مرة أخرى.",
      });
  }
}
