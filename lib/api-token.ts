import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { db, withTransaction } from "./db.ts";
import type { ApiTokenStatus } from "./types.ts";

const API_TOKEN_HASH_KEY = "api_token_hash";
const API_TOKEN_PREVIEW_KEY = "api_token_preview";
const API_TOKEN_UPDATED_AT_KEY = "api_token_updated_at";

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function readSetting(key: string): string {
  const row = db.prepare("SELECT value FROM settings WHERE key=?").get(key) as
    | { value: string }
    | undefined;
  return row?.value || "";
}

function readEnvApiToken(): string {
  return (process.env.API_TOKEN || "").trim();
}

export function getApiTokenStatus(): ApiTokenStatus {
  const dbHash = readSetting(API_TOKEN_HASH_KEY);
  const envConfigured = Boolean(readEnvApiToken());
  if (dbHash) {
    return {
      configured: true,
      source: "web",
      preview: readSetting(API_TOKEN_PREVIEW_KEY) || "已保存",
      updatedAt: readSetting(API_TOKEN_UPDATED_AT_KEY) || null,
      envConfigured,
    };
  }
  if (envConfigured) {
    return {
      configured: true,
      source: "env",
      preview: "环境变量 API_TOKEN",
      updatedAt: null,
      envConfigured: true,
    };
  }
  return {
    configured: false,
    source: "none",
    preview: "",
    updatedAt: null,
    envConfigured: false,
  };
}

export function generateApiToken(): { token: string; status: ApiTokenStatus } {
  const token = `rh_tok_${randomBytes(24).toString("base64url")}`;
  const hash = sha256(token);
  const preview = `${token.slice(0, 11)}...${token.slice(-4)}`;
  const updatedAt = new Date().toISOString();

  const upsert = db.prepare(
    "INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
  );
  withTransaction(() => {
    upsert.run(API_TOKEN_HASH_KEY, hash);
    upsert.run(API_TOKEN_PREVIEW_KEY, preview);
    upsert.run(API_TOKEN_UPDATED_AT_KEY, updatedAt);
  });

  return { token, status: getApiTokenStatus() };
}

export function revokeApiToken(): ApiTokenStatus {
  withTransaction(() => {
    db.prepare("DELETE FROM settings WHERE key IN (?,?,?)").run(
      API_TOKEN_HASH_KEY,
      API_TOKEN_PREVIEW_KEY,
      API_TOKEN_UPDATED_AT_KEY,
    );
  });
  return getApiTokenStatus();
}

export function verifyApiTokenValue(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed) return false;

  const dbHash = readSetting(API_TOKEN_HASH_KEY);
  const envToken = readEnvApiToken();
  const expectedHash = dbHash || (envToken ? sha256(envToken) : "");
  if (!expectedHash) return false;

  const expectedBuf = Buffer.from(expectedHash, "hex");
  const candidateBuf = Buffer.from(sha256(trimmed), "hex");
  if (expectedBuf.length !== candidateBuf.length || expectedBuf.length === 0) {
    return false;
  }
  return timingSafeEqual(expectedBuf, candidateBuf);
}
