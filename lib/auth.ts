import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { verifyApiTokenValue } from "./api-token.ts";
import { db } from "./db.ts";
import type { SecurityOverview } from "./types.ts";

const SESSION_COOKIE = "renewal_hub_session";

interface RequestMetadata {
  ipAddress?: string;
  userAgent?: string;
}

function isAuthDisabled(): boolean {
  return process.env.RENEWAL_HUB_AUTH_DISABLED === "true";
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 64).toString("hex");
}

function writeLoginAudit(
  username: string,
  success: boolean,
  meta: RequestMetadata,
  reason = "",
) {
  db.prepare(
    `INSERT INTO login_audit (id,username,success,ip_address,user_agent,reason,created_at)
    VALUES (?,?,?,?,?,?,?)`,
  ).run(
    crypto.randomUUID(),
    username.slice(0, 120),
    success ? 1 : 0,
    meta.ipAddress || "",
    meta.userAgent || "",
    reason,
    new Date().toISOString(),
  );
}

function getLockState(username: string) {
  return db
    .prepare("SELECT failed_attempts,locked_until,last_failed_at FROM login_locks WHERE username=?")
    .get(username) as
    | { failed_attempts: number; locked_until: string | null; last_failed_at: string | null }
    | undefined;
}

function recordFailedLogin(username: string, meta: RequestMetadata, reason: string): never {
  const lock = getLockState(username);
  const attempts = (lock?.failed_attempts || 0) + 1;
  const lockedUntil = attempts >= 5 ? new Date(Date.now() + 900_000).toISOString() : null;

  db.prepare(
    `INSERT INTO login_locks (username,failed_attempts,locked_until,last_failed_at) VALUES (?,?,?,?)
    ON CONFLICT(username) DO UPDATE SET failed_attempts=excluded.failed_attempts,
      locked_until=excluded.locked_until,last_failed_at=excluded.last_failed_at`,
  ).run(username, attempts, lockedUntil, new Date().toISOString());

  writeLoginAudit(username, false, meta, reason);
  if (lockedUntil) {
    throw new Error("登录失败次数过多，已锁定 15 分钟");
  }
  throw new Error(`用户名或密码不正确，还可尝试 ${5 - attempts} 次`);
}

export function requestMeta(request: Request): RequestMetadata {
  return {
    ipAddress: (
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "本机"
    ).slice(0, 80),
    userAgent: (request.headers.get("user-agent") || "未知设备").slice(0, 500),
  };
}

export function hasAdmin(): boolean {
  const row = db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number };
  return Number(row.count) > 0;
}

export async function createAdmin(
  username: string,
  password: string,
  meta: RequestMetadata = {},
) {
  if (hasAdmin()) throw new Error("管理员已经存在");
  if (username.trim().length < 2) throw new Error("用户名至少需要 2 个字符");
  if (password.length < 8) throw new Error("密码至少需要 8 个字符");

  const salt = randomBytes(16).toString("hex");
  db.prepare(
    "INSERT INTO users (id,username,password_hash,password_salt,created_at) VALUES (?,?,?,?,?)",
  ).run(
    crypto.randomUUID(),
    username.trim(),
    hashPassword(password, salt),
    salt,
    new Date().toISOString(),
  );
  return login(username, password, meta);
}

export async function login(username: string, password: string, meta: RequestMetadata = {}) {
  const normalizedUsername = username.trim().slice(0, 120);
  const lock = getLockState(normalizedUsername);
  if (lock?.locked_until && Date.parse(lock.locked_until) > Date.now()) {
    const minutes = Math.max(1, Math.ceil((Date.parse(lock.locked_until) - Date.now()) / 60_000));
    writeLoginAudit(normalizedUsername, false, meta, "locked");
    throw new Error(`账号暂时锁定，请 ${minutes} 分钟后再试`);
  }
  if (lock?.locked_until && Date.parse(lock.locked_until) <= Date.now()) {
    db.prepare("DELETE FROM login_locks WHERE username=?").run(normalizedUsername);
  }

  const user = db
    .prepare("SELECT * FROM users WHERE username=?")
    .get(normalizedUsername) as
    | { id: string; username: string; password_hash: string; password_salt: string }
    | undefined;

  if (!user) {
    hashPassword(password, "00000000000000000000000000000000");
    return recordFailedLogin(normalizedUsername, meta, "invalid_credentials");
  }

  const expected = Buffer.from(user.password_hash, "hex");
  const actual = Buffer.from(hashPassword(password, user.password_salt), "hex");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return recordFailedLogin(normalizedUsername, meta, "invalid_credentials");
  }

  db.prepare("DELETE FROM login_locks WHERE username=?").run(normalizedUsername);
  writeLoginAudit(normalizedUsername, true, meta, "login_success");

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 2_592_000_000);
  const now = new Date().toISOString();

  db.prepare("DELETE FROM sessions WHERE expires_at<?").run(now);
  db.prepare(
    `INSERT INTO sessions
    (id,user_id,token_hash,expires_at,created_at,ip_address,user_agent,last_seen_at) VALUES (?,?,?,?,?,?,?,?)`,
  ).run(
    crypto.randomUUID(),
    user.id,
    sha256(token),
    expiresAt.toISOString(),
    now,
    meta.ipAddress || "",
    meta.userAgent || "",
    now,
  );

  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.COOKIE_SECURE === "true",
    expires: expiresAt,
    path: "/",
  });

  return { id: user.id, username: user.username };
}

export async function logout() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    db.prepare("DELETE FROM sessions WHERE token_hash=?").run(sha256(token));
  }
  cookieStore.delete(SESSION_COOKIE);
}

async function readActiveSession() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const tokenHash = sha256(token);
  const session = db
    .prepare(
      `SELECT sessions.id AS session_id,sessions.user_id,sessions.ip_address,sessions.user_agent,
    sessions.created_at,sessions.last_seen_at,sessions.expires_at,users.username
    FROM sessions JOIN users ON users.id=sessions.user_id
    WHERE sessions.token_hash=? AND sessions.expires_at>?`,
    )
    .get(tokenHash, new Date().toISOString()) as
    | {
        session_id: string;
        user_id: string;
        username: string;
      }
    | undefined;
  if (session) {
    db.prepare("UPDATE sessions SET last_seen_at=? WHERE id=?").run(
      new Date().toISOString(),
      session.session_id,
    );
  }
  return session || null;
}

export async function currentUser() {
  if (isAuthDisabled()) {
    const firstUser = db
      .prepare("SELECT id,username FROM users ORDER BY created_at LIMIT 1")
      .get() as { id: string; username: string } | undefined;
    return {
      id: firstUser?.id || "preview-user",
      username: firstUser?.username || "preview",
      sessionId: "preview-session",
    };
  }
  const session = await readActiveSession();
  return session
    ? {
        id: session.user_id,
        username: session.username,
        sessionId: session.session_id,
      }
    : null;
}

async function readApiTokenUser() {
  const auth = (await headers()).get("authorization") || "";
  const match = auth.match(/^Bearer\s+(.+)$/i);
  const candidate = match?.[1]?.trim() || "";
  if (!candidate || !verifyApiTokenValue(candidate)) return null;
  const firstUser = db
    .prepare("SELECT id,username FROM users ORDER BY created_at LIMIT 1")
    .get() as { id: string; username: string } | undefined;
  return {
    id: firstUser?.id || "api-token",
    username: firstUser?.username || "api-token",
    sessionId: "",
  };
}

export async function requireUser() {
  if (isAuthDisabled()) {
    return (
      (await currentUser()) || {
        id: "preview-user",
        username: "preview",
        sessionId: "preview-session",
      }
    );
  }
  const user = await currentUser();
  if (user) return user;
  const tokenUser = await readApiTokenUser();
  if (tokenUser) return tokenUser;
  throw new Error("UNAUTHORIZED");
}

export async function requireSessionUser() {
  if (isAuthDisabled()) {
    return (
      (await currentUser()) || {
        id: "preview-user",
        username: "preview",
        sessionId: "preview-session",
      }
    );
  }
  const user = await currentUser();
  if (user) return user;
  const tokenUser = await readApiTokenUser();
  if (tokenUser) throw new Error("FORBIDDEN_API_TOKEN");
  throw new Error("UNAUTHORIZED");
}

export async function securityOverview(): Promise<SecurityOverview> {
  const user = await requireSessionUser();
  const sessions = db
    .prepare(
      `SELECT id,ip_address,user_agent,created_at,last_seen_at,expires_at
    FROM sessions WHERE user_id=? AND expires_at>? ORDER BY last_seen_at DESC`,
    )
    .all(user.id, new Date().toISOString()) as SecurityOverview["sessions"];

  const audits = db
    .prepare(
      `SELECT id,username,success,ip_address,user_agent,reason,created_at
    FROM login_audit ORDER BY created_at DESC LIMIT 50`,
    )
    .all() as SecurityOverview["audits"];

  const lock = getLockState(user.username) || {
    failed_attempts: 0,
    locked_until: null,
    last_failed_at: null,
  };

  return {
    currentSessionId: user.sessionId,
    sessions,
    audits,
    lock,
    policy: {
      maxFailures: 5,
      lockMinutes: 15,
    },
  };
}

export async function revokeSession(sessionId: string) {
  const user = await requireSessionUser();
  db.prepare("DELETE FROM sessions WHERE id=? AND user_id=?").run(sessionId, user.id);
  return { revoked: true, current: sessionId === user.sessionId };
}

export async function revokeOtherSessions() {
  const user = await requireSessionUser();
  const res = db
    .prepare("DELETE FROM sessions WHERE user_id=? AND id!=?")
    .run(user.id, user.sessionId);
  return { revoked: Number(res.changes) };
}
