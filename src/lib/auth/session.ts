import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { getPool } from "../db";

export type Role = "teacher" | "admin";

export interface Session {
  role: Role;
  expiresAt: string;
}

const COOKIE_NAME = "nm_session";
/** Absolute session lifetime; after it the code must be entered again. */
export const SESSION_TTL_HOURS = 12;

/** Failed-login limits within a sliding window. */
const FAILURE_WINDOW_MINUTES = 15;
const MAX_FAILURES_PER_CLIENT = 5;
/** Caps distributed guessing even if client addresses are spoofed. */
const MAX_FAILURES_GLOBAL = 50;

const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest();
const sha256Hex = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

export type AccessConfig = { ok: true; teacher: string; admin: string } | { ok: false; reason: string };

/**
 * Codes come only from TEACHER_ACCESS_CODE and ADMIN_ACCESS_CODE. If either is
 * missing or both are equal, nobody gets access (roles would be ambiguous).
 */
export function accessConfig(): AccessConfig {
  const teacher = process.env.TEACHER_ACCESS_CODE ?? "";
  const admin = process.env.ADMIN_ACCESS_CODE ?? "";
  if (!teacher.trim() || !admin.trim()) {
    return { ok: false, reason: "TEACHER_ACCESS_CODE i ADMIN_ACCESS_CODE moraju biti podešeni na serveru." };
  }
  if (teacher === admin) {
    return { ok: false, reason: "TEACHER_ACCESS_CODE i ADMIN_ACCESS_CODE ne smeju imati istu vrednost." };
  }
  return { ok: true, teacher, admin };
}

/** Constant-time comparison (hashing first equalizes lengths). */
function codeMatches(input: string, expected: string): boolean {
  return timingSafeEqual(sha256(input), sha256(expected));
}

/**
 * Current session from the cookie, validated against the database on every
 * request. Returns null when access is not configured, so no data is served.
 * Deduplicated within one render via React `cache`.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  if (!accessConfig().ok) return null;
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const { rows } = await getPool().query<{ role: Role; expires_at: Date }>(
    "select role, expires_at from auth_sessions where token_hash = $1 and expires_at > now()",
    [sha256Hex(token)],
  );
  return rows[0] ? { role: rows[0].role, expiresAt: rows[0].expires_at.toISOString() } : null;
});

export type AuthCheck = { ok: true; session: Session } | { ok: false; message: string };

/** For Server Actions and Route Handlers: any signed-in role. */
export async function requireSession(): Promise<AuthCheck> {
  const session = await getSession();
  return session
    ? { ok: true, session }
    : { ok: false, message: "Prijava je istekla ili ne postoji. Osvežite stranicu i unesite pristupni kod." };
}

/** For admin-only Server Actions and Route Handlers. */
export async function requireAdmin(): Promise<AuthCheck> {
  const check = await requireSession();
  if (!check.ok) return check;
  return check.session.role === "admin"
    ? check
    : { ok: false, message: "Ova funkcija je dostupna samo administratoru." };
}

/** Client address as seen behind the hosting proxy; hashed before storage. */
async function clientKey(): Promise<string> {
  const h = await headers();
  const address = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "unknown";
  return sha256Hex(`nukleus-login:${address}`);
}

/**
 * Secure cookies whenever the request is not plain http, i.e. always on an
 * HTTPS host (the proxy reports https or nothing) and never for `next dev`.
 */
async function shouldUseSecureCookie(): Promise<boolean> {
  if (process.env.NODE_ENV !== "production") return false;
  const h = await headers();
  // The hosting proxy's header wins; otherwise the browser's Origin (always
  // sent with the login POST) tells whether the page was opened over http.
  let proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (!proto) {
    try {
      proto = new URL(h.get("origin") ?? "").protocol.replace(":", "");
    } catch {
      proto = undefined;
    }
  }
  return proto !== "http";
}

export type LoginResult =
  | { status: "ok"; role: Role }
  | { status: "invalid"; message: string }
  | { status: "locked"; message: string }
  | { status: "unconfigured"; message: string };

export async function logIn(code: string): Promise<LoginResult> {
  const config = accessConfig();
  if (!config.ok) return { status: "unconfigured", message: `Pristup nije podešen: ${config.reason}` };

  const pool = getPool();
  const key = await clientKey();
  // Prune old attempts and expired sessions opportunistically.
  await pool.query(`delete from auth_failures where attempted_at < now() - interval '1 day'`);
  await pool.query(`delete from auth_sessions where expires_at < now()`);

  const { rows } = await pool.query<{ client: number; total: number; oldest: Date | null }>(
    `select count(*) filter (where client_key = $1)::int as client,
            count(*)::int as total,
            min(attempted_at) filter (where client_key = $1) as oldest
       from auth_failures
      where attempted_at > now() - make_interval(mins => $2)`,
    [key, FAILURE_WINDOW_MINUTES],
  );
  const { client, total, oldest } = rows[0];
  if (client >= MAX_FAILURES_PER_CLIENT || total >= MAX_FAILURES_GLOBAL) {
    const unlockAt = oldest ? oldest.getTime() + FAILURE_WINDOW_MINUTES * 60_000 : Date.now() + FAILURE_WINDOW_MINUTES * 60_000;
    const minutes = Math.max(1, Math.ceil((unlockAt - Date.now()) / 60_000));
    return {
      status: "locked",
      message: `Previše neuspelih pokušaja. Pokušajte ponovo za ${client >= MAX_FAILURES_PER_CLIENT ? minutes : FAILURE_WINDOW_MINUTES} min.`,
    };
  }

  // Check both codes every time (no early exit that would reveal which matched).
  const isAdmin = codeMatches(code, config.admin);
  const isTeacher = codeMatches(code, config.teacher);
  const role: Role | null = isAdmin ? "admin" : isTeacher ? "teacher" : null;

  if (!role) {
    await pool.query("insert into auth_failures (client_key) values ($1)", [key]);
    const left = MAX_FAILURES_PER_CLIENT - client - 1;
    return {
      status: "invalid",
      message: left > 0 ? `Pogrešan pristupni kod. Preostalo pokušaja: ${left}.` : "Pogrešan pristupni kod. Pristup je privremeno blokiran.",
    };
  }

  await pool.query("delete from auth_failures where client_key = $1", [key]);
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_TTL_HOURS * 3_600_000);
  await pool.query("insert into auth_sessions (token_hash, role, expires_at) values ($1, $2, $3)", [
    sha256Hex(token),
    role,
    expires,
  ]);
  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: await shouldUseSecureCookie(),
    sameSite: "lax",
    path: "/",
    expires,
  });
  return { status: "ok", role };
}

export async function logOut(): Promise<void> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (token && /^[0-9a-f]{64}$/.test(token)) {
    await getPool().query("delete from auth_sessions where token_hash = $1", [sha256Hex(token)]);
  }
  store.delete(COOKIE_NAME);
}
