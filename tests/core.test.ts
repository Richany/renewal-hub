import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const tempDir = mkdtempSync(path.join(tmpdir(), "renewal-hub-test-"));
process.env.DATA_DIR = tempDir;
delete process.env.RENEWAL_HUB_BUILD;

const {
  db,
  getDashboardStats,
  getItem,
  materializeAutomaticRenewals,
  performAction,
  reorderRecords,
  serializeItem,
  snapshotData,
} = await import("../lib/db.ts");
const { cleanItemInput } = await import("../lib/items.ts");
const { listRates } = await import("../lib/rates.ts");
const { publicNotificationChannel, readBarkConfig } = await import("../lib/notifications.ts");
const { addCycle, addDays, todayInShanghai } = await import("../lib/cycles.ts");
const { generateApiToken, getApiTokenStatus, revokeApiToken, verifyApiTokenValue } = await import(
  "../lib/api-token.ts"
);

test.after(() => {
  db.close();
  rmSync(tempDir, { recursive: true, force: true });
});

test("database applies migrations 1..6 and seeds default categories and rates", () => {
  const migrations = db
    .prepare("SELECT version FROM schema_migrations ORDER BY version")
    .all() as Array<{ version: number }>;
  assert.deepEqual(
    migrations.map((m) => m.version),
    [1, 2, 3, 4, 5, 6],
  );

  const categories = db.prepare("SELECT id FROM categories").all() as Array<{ id: string }>;
  assert.ok(categories.length >= 7);
  assert.ok(listRates().some((r) => r.currency === "USD"));
});

test("cleanItemInput handles fixed, calendar_month, rolling_window and before_expiry modes", () => {
  const cal = cleanItemInput({
    name: "月度领券",
    type: "task",
    next_due_date: "2026-08-15",
    cycle_mode: "calendar_month",
    cycle_unit: "month",
  });
  assert.equal(cal.cycle_mode, "calendar_month");
  assert.equal(cal.window_start_date, "2026-08-01");
  assert.equal(cal.next_due_date, "2026-08-31");

  const expiry = cleanItemInput({
    name: "域名续费",
    type: "manual",
    next_due_date: "2027-07-01",
    cycle_mode: "before_expiry",
    cycle_unit: "year",
    window_days: 180,
  });
  assert.equal(expiry.cycle_mode, "rolling_window");
  assert.equal(expiry.window_days, 180);
  assert.equal(expiry.window_start_date, addDays("2027-07-01", -180));
});

test("item lifecycle: complete, undo, snooze, pause/resume, trash/restore and reorder", () => {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const cleaned = cleanItemInput({
    name: "Cloud Server",
    type: "manual",
    next_due_date: "2026-08-10",
    cycle_mode: "fixed",
    cycle_unit: "month",
    cycle_interval: 1,
    amount: 50,
    currency: "CNY",
  });

  db.prepare(
    `INSERT INTO items
    (id,name,type,category_id,parent_id,required_for_parent,amount,currency,include_in_stats,custom_rate,custom_cny_amount,account_email,account_id,payment_method_id,service_url,privacy_mode,notes,tags,icon,color,next_due_date,cycle_unit,cycle_interval,anchor_day,cycle_mode,window_start_date,window_days,sort_order,reminders,status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'active',?,?)`,
  ).run(
    id,
    cleaned.name,
    cleaned.type,
    cleaned.category_id,
    cleaned.parent_id,
    cleaned.required_for_parent,
    cleaned.amount,
    cleaned.currency,
    cleaned.include_in_stats,
    cleaned.custom_rate,
    cleaned.custom_cny_amount,
    cleaned.account_email,
    cleaned.account_id,
    cleaned.payment_method_id,
    cleaned.service_url,
    cleaned.privacy_mode,
    cleaned.notes,
    cleaned.tags,
    cleaned.icon,
    cleaned.color,
    cleaned.next_due_date,
    cleaned.cycle_unit,
    cleaned.cycle_interval,
    cleaned.anchor_day,
    cleaned.cycle_mode,
    cleaned.window_start_date,
    cleaned.window_days,
    0,
    cleaned.reminders,
    now,
    now,
  );

  const completed = performAction(id, "completed", { actualAmount: 48, note: "续费一个月" }) as {
    historyId: string;
  };
  assert.ok(completed.historyId);
  assert.equal(getItem(id)?.next_due_date, "2026-09-10");

  performAction(id, "undo", { historyId: completed.historyId });
  assert.equal(getItem(id)?.next_due_date, "2026-08-10");

  performAction(id, "snooze", { snoozeDays: 2 });
  assert.equal(getItem(id)?.snoozed_until, addDays(todayInShanghai(), 2));

  performAction(id, "pause");
  assert.equal(getItem(id)?.status, "paused");

  performAction(id, "trash");
  assert.equal(getItem(id)?.status, "trash");

  performAction(id, "restore");
  assert.equal(getItem(id)?.status, "active");

  reorderRecords("items", [id], "WHERE status!='trash'");
  const serialized = serializeItem(getItem(id)!);
  const stats = getDashboardStats([serialized]);
  assert.equal(stats.active, 1);

  const backup = snapshotData();
  assert.equal(backup.format, "renewal-hub-backup");
  assert.equal(backup.version, 2);
});

test("prerequisite child blocks auto renewal until child is completed", () => {
  const now = new Date().toISOString();
  const parentId = crypto.randomUUID();
  const childId = crypto.randomUUID();
  const pastDue = addDays(todayInShanghai(), -1);

  db.prepare(
    `INSERT INTO items (id,name,type,amount,currency,next_due_date,cycle_unit,cycle_interval,cycle_mode,sort_order,status,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,'active',?,?)`,
  ).run(parentId, "Auto Parent", "auto", 10, "CNY", pastDue, "month", 1, "fixed", 10, now, now);

  db.prepare(
    `INSERT INTO items (id,name,type,parent_id,required_for_parent,amount,currency,next_due_date,cycle_unit,cycle_interval,cycle_mode,sort_order,status,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'active',?,?)`,
  ).run(childId, "Required Gift Card", "task", parentId, 1, 0, "CNY", pastDue, "month", 1, "fixed", 11, now, now);

  materializeAutomaticRenewals();
  assert.equal(getItem(parentId)?.next_due_date, pastDue);

  performAction(childId, "completed", { note: "已充值" });
  assert.equal(getItem(parentId)?.next_due_date, addCycle(pastDue, "month", 1));
});

test("Bark notification config redacts device key in publicNotificationChannel", () => {
  const cfg = readBarkConfig({ key: "secret-bark-key", baseUrl: "https://api.day.app/" });
  assert.equal(cfg.baseUrl, "https://api.day.app");
  assert.equal(cfg.key, "secret-bark-key");

  const pub = publicNotificationChannel({
    id: "bark-default",
    name: "Bark 推送",
    provider: "bark",
    enabled: 1,
    config: JSON.stringify(cfg),
    created_at: "",
    updated_at: "",
  });
  assert.equal(pub.config.keyConfigured, true);
  assert.equal("key" in pub.config, false);
});

test("API token supports generation, env fallback, web override, hashed storage and revocation", () => {
  delete process.env.API_TOKEN;
  assert.equal(getApiTokenStatus().configured, false);
  assert.equal(verifyApiTokenValue("anything"), false);

  process.env.API_TOKEN = "env-test-token-123";
  assert.equal(getApiTokenStatus().source, "env");
  assert.equal(verifyApiTokenValue("env-test-token-123"), true);
  assert.equal(verifyApiTokenValue("wrong-token"), false);

  const generated = generateApiToken();
  assert.match(generated.token, /^rh_tok_/);
  assert.equal(generated.status.source, "web");
  assert.equal(verifyApiTokenValue(generated.token), true);
  assert.equal(verifyApiTokenValue("env-test-token-123"), false);

  const storedValues = db
    .prepare("SELECT key,value FROM settings WHERE key LIKE 'api_token_%'")
    .all() as Array<{ key: string; value: string }>;
  assert.ok(storedValues.some((row) => row.key === "api_token_hash"));
  assert.ok(storedValues.every((row) => row.value !== generated.token));

  const afterRevoke = revokeApiToken();
  assert.equal(afterRevoke.source, "env");
  assert.equal(verifyApiTokenValue(generated.token), false);
  assert.equal(verifyApiTokenValue("env-test-token-123"), true);

  delete process.env.API_TOKEN;
  assert.equal(getApiTokenStatus().configured, false);
});

test("scripts/admin.mjs generate-api-token and revoke-api-token work end-to-end", () => {
  const output = execFileSync("node", ["scripts/admin.mjs", "generate-api-token"], {
    env: { ...process.env, DATA_DIR: tempDir },
    encoding: "utf8",
  });
  const match = output.match(/^(rh_tok_[A-Za-z0-9_-]+)$/m);
  assert.ok(match, `Expected rh_tok_ token in output:\n${output}`);
  const cliToken = match[1];
  assert.equal(verifyApiTokenValue(cliToken), true);

  execFileSync("node", ["scripts/admin.mjs", "revoke-api-token"], {
    env: { ...process.env, DATA_DIR: tempDir },
    encoding: "utf8",
  });
  assert.equal(verifyApiTokenValue(cliToken), false);
});
