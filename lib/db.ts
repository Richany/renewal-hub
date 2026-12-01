import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  addCycle,
  addDays,
  firstDayOfMonth,
  getUrgency,
  lastDayOfMonth,
  normalizedMonthlyAmount,
  reminderTriggerDate,
  todayInShanghai,
} from "./cycles.ts";
import type {
  ActiveReminderRow,
  DashboardStats,
  HistoryRow,
  ItemRow,
  OccurrenceRow,
  SerializedItem,
} from "./types.ts";

function ensureColumn(database: DatabaseSync, table: string, columnDef: string) {
  const colName = columnDef.trim().split(/\s+/)[0];
  const columns = database.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!columns.some((col) => col.name === colName)) {
    database.exec(`ALTER TABLE ${table} ADD COLUMN ${columnDef}`);
  }
}

interface Migration {
  version: number;
  name: string;
  run: (database: DatabaseSync) => void;
}

const migrations: Migration[] = [
  {
    version: 1,
    name: "baseline",
    run: () => undefined,
  },
  {
    version: 2,
    name: "product-foundation",
    run(database) {
      ensureColumn(database, "sessions", "ip_address TEXT NOT NULL DEFAULT ''");
      ensureColumn(database, "sessions", "user_agent TEXT NOT NULL DEFAULT ''");
      ensureColumn(database, "sessions", "last_seen_at TEXT");
      ensureColumn(database, "items", "account_id TEXT");
      ensureColumn(database, "items", "payment_method_id TEXT");
      ensureColumn(database, "items", "service_url TEXT NOT NULL DEFAULT ''");
      ensureColumn(database, "items", "privacy_mode INTEGER NOT NULL DEFAULT 0");
      ensureColumn(database, "history", "occurrence_id TEXT");
      ensureColumn(database, "history", "group_id TEXT");
      ensureColumn(database, "history", "actual_amount REAL");
      ensureColumn(database, "history", "actual_currency TEXT");
      ensureColumn(database, "history", "actual_cny_amount REAL");
      ensureColumn(database, "history", "previous_due_date TEXT");
      ensureColumn(database, "history", "next_due_date TEXT");
      ensureColumn(database, "history", "before_state TEXT");
      ensureColumn(database, "history", "after_state TEXT");
      ensureColumn(database, "history", "undone_at TEXT");
      database.exec(`
        CREATE TABLE IF NOT EXISTS login_audit (
          id TEXT PRIMARY KEY,
          username TEXT NOT NULL,
          success INTEGER NOT NULL,
          ip_address TEXT NOT NULL DEFAULT '',
          user_agent TEXT NOT NULL DEFAULT '',
          reason TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS login_locks (
          username TEXT PRIMARY KEY,
          failed_attempts INTEGER NOT NULL DEFAULT 0,
          locked_until TEXT,
          last_failed_at TEXT
        );

        CREATE TABLE IF NOT EXISTS accounts (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT NOT NULL DEFAULT '',
          region TEXT NOT NULL DEFAULT '',
          provider TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS payment_methods (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'other',
          currency TEXT NOT NULL DEFAULT 'CNY',
          last_four TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS occurrences (
          id TEXT PRIMARY KEY,
          item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
          scheduled_date TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','completed','skipped','auto_renewed','overdue')),
          actual_amount REAL,
          actual_currency TEXT,
          actual_cny_amount REAL,
          completed_at TEXT,
          note TEXT NOT NULL DEFAULT '',
          new_due_date TEXT,
          group_id TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE(item_id, scheduled_date)
        );

        CREATE TABLE IF NOT EXISTS reminder_events (
          id TEXT PRIMARY KEY,
          item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
          scheduled_date TEXT NOT NULL,
          reminder_days INTEGER NOT NULL,
          trigger_date TEXT NOT NULL,
          dismissed_at TEXT,
          created_at TEXT NOT NULL,
          UNIQUE(item_id, scheduled_date, reminder_days)
        );

        CREATE TABLE IF NOT EXISTS notification_channels (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          provider TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 0,
          config TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_login_audit_created ON login_audit(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_sessions_user_expiry ON sessions(user_id, expires_at);
        CREATE INDEX IF NOT EXISTS idx_occurrences_item_date ON occurrences(item_id, scheduled_date DESC);
        CREATE INDEX IF NOT EXISTS idx_occurrences_status_date ON occurrences(status, scheduled_date);
        CREATE INDEX IF NOT EXISTS idx_reminders_trigger ON reminder_events(trigger_date, dismissed_at);
        CREATE INDEX IF NOT EXISTS idx_items_account ON items(account_id);
        CREATE INDEX IF NOT EXISTS idx_items_payment ON items(payment_method_id);
      `);
    },
  },
  {
    version: 3,
    name: "flexible-task-windows",
    run(database) {
      ensureColumn(database, "items", "cycle_mode TEXT NOT NULL DEFAULT 'fixed'");
      ensureColumn(database, "items", "window_start_date TEXT");
      database.exec(
        "CREATE INDEX IF NOT EXISTS idx_items_window_start ON items(cycle_mode,window_start_date)",
      );
    },
  },
  {
    version: 4,
    name: "ordered-lists",
    run(database) {
      ensureColumn(database, "items", "sort_order INTEGER NOT NULL DEFAULT 0");
      ensureColumn(database, "accounts", "sort_order INTEGER NOT NULL DEFAULT 0");
      ensureColumn(database, "payment_methods", "sort_order INTEGER NOT NULL DEFAULT 0");
      database.exec(`
        UPDATE items SET sort_order=rowid WHERE sort_order=0;
        UPDATE accounts SET sort_order=rowid WHERE sort_order=0;
        UPDATE payment_methods SET sort_order=rowid WHERE sort_order=0;
        CREATE INDEX IF NOT EXISTS idx_items_sort_order ON items(sort_order);
        CREATE INDEX IF NOT EXISTS idx_accounts_sort_order ON accounts(sort_order);
        CREATE INDEX IF NOT EXISTS idx_payment_methods_sort_order ON payment_methods(sort_order);
      `);
    },
  },
  {
    version: 5,
    name: "expiry-window-and-reminder-defaults",
    run(database) {
      ensureColumn(database, "items", "window_days INTEGER NOT NULL DEFAULT 0");
      database.exec(`
        CREATE TEMP TABLE _renewal_default_reminders AS
          SELECT id FROM items
          WHERE replace(replace(replace(trim(reminders),' ',''),char(10),''),char(13),'')='[7,3,1]';
        UPDATE items SET reminders='[3,1]' WHERE id IN (SELECT id FROM _renewal_default_reminders);
        DELETE FROM reminder_events WHERE item_id IN (SELECT id FROM _renewal_default_reminders);
        DROP TABLE _renewal_default_reminders;
      `);
    },
  },
  {
    version: 6,
    name: "notification-deliveries",
    run(database) {
      database.exec(`
        CREATE TABLE IF NOT EXISTS notification_deliveries (
          id TEXT PRIMARY KEY,
          reminder_event_id TEXT NOT NULL REFERENCES reminder_events(id) ON DELETE CASCADE,
          channel_id TEXT NOT NULL REFERENCES notification_channels(id) ON DELETE CASCADE,
          sent_at TEXT,
          last_attempt_at TEXT,
          error TEXT NOT NULL DEFAULT '',
          UNIQUE(reminder_event_id, channel_id)
        );
        CREATE INDEX IF NOT EXISTS idx_notification_deliveries_event
          ON notification_deliveries(reminder_event_id, channel_id);
      `);
    },
  },
];

export const dataDir = process.env.DATA_DIR || path.join(process.cwd(), "data");
export const isBuildPhase = process.env.RENEWAL_HUB_BUILD === "1";

if (!isBuildPhase) {
  mkdirSync(dataDir, { recursive: true });
}

const globalForDb = globalThis as typeof globalThis & { renewalHubDb?: DatabaseSync };

export const db: DatabaseSync =
  globalForDb.renewalHubDb ||
  new DatabaseSync(isBuildPhase ? ":memory:" : path.join(dataDir, "renewal-hub.sqlite"));

if (!globalForDb.renewalHubDb) {
  globalForDb.renewalHubDb = db;
}

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    icon TEXT NOT NULL,
    color TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('auto','manual','task','one_time')),
    category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
    parent_id TEXT REFERENCES items(id) ON DELETE SET NULL,
    required_for_parent INTEGER NOT NULL DEFAULT 1,
    amount REAL NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'CNY',
    include_in_stats INTEGER NOT NULL DEFAULT 1,
    custom_rate REAL,
    custom_cny_amount REAL,
    account_email TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '[]',
    icon TEXT NOT NULL DEFAULT 'sparkles',
    color TEXT NOT NULL DEFAULT '#3b82f6',
    next_due_date TEXT NOT NULL,
    cycle_unit TEXT NOT NULL DEFAULT 'month' CHECK(cycle_unit IN ('none','day','week','month','year')),
    cycle_interval INTEGER NOT NULL DEFAULT 1,
    anchor_day INTEGER,
    cycle_mode TEXT NOT NULL DEFAULT 'fixed' CHECK(cycle_mode IN ('fixed','calendar_month','rolling_window')),
    window_start_date TEXT,
    window_days INTEGER NOT NULL DEFAULT 0,
    reminders TEXT NOT NULL DEFAULT '[3,1]',
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','archived','completed','trash')),
    snoozed_until TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS history (
    id TEXT PRIMARY KEY,
    item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    scheduled_date TEXT NOT NULL,
    parent_due TEXT,
    amount REAL NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'CNY',
    cny_amount REAL NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS exchange_rates (
    currency TEXT PRIMARY KEY,
    rate_to_cny REAL NOT NULL,
    source TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_items_status_due ON items(status, next_due_date);
  CREATE INDEX IF NOT EXISTS idx_items_parent ON items(parent_id);
  CREATE INDEX IF NOT EXISTS idx_history_item_date ON history(item_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_sessions_hash ON sessions(token_hash);
`);

db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TEXT NOT NULL
)`);

const appliedVersions = new Set(
  (db.prepare("SELECT version FROM schema_migrations").all() as Array<{ version: number }>).map(
    (row) => row.version,
  ),
);

for (const migration of migrations) {
  if (!appliedVersions.has(migration.version)) {
    db.exec("BEGIN IMMEDIATE");
    try {
      migration.run(db);
      db.prepare("INSERT INTO schema_migrations (version,name,applied_at) VALUES (?,?,?)").run(
        migration.version,
        migration.name,
        new Date().toISOString(),
      );
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
}

db.exec("PRAGMA optimize");

const initTimestamp = new Date().toISOString();
const categoryCountRow = db.prepare("SELECT COUNT(*) AS count FROM categories").get() as {
  count: number;
};
if (!Number(categoryCountRow.count)) {
  const insertCategory = db.prepare(
    "INSERT INTO categories (id,name,icon,color,sort_order,created_at) VALUES (?,?,?,?,?,?)",
  );
  const defaults: Array<[string, string, string, string]> = [
    ["cat-subscription", "数字订阅", "sparkles", "#7c6cf2"],
    ["cat-membership", "会员权益", "crown", "#f59e0b"],
    ["cat-server", "服务器", "server", "#0ea5e9"],
    ["cat-domain", "域名", "globe", "#3b82f6"],
    ["cat-gift", "礼品卡 / 充值", "wallet", "#ec4899"],
    ["cat-reward", "领取与兑换", "gift", "#22c55e"],
    ["cat-other", "其他", "box", "#64748b"],
  ];
  defaults.forEach((entry, index) => {
    insertCategory.run(...entry, index, initTimestamp);
  });
}

const insertDefaultRate = db.prepare(
  "INSERT OR IGNORE INTO exchange_rates (currency,rate_to_cny,source,updated_at) VALUES (?,?,?,?)",
);
const defaultRates: Array<[string, number]> = [
  ["CNY", 1],
  ["USD", 7.2],
  ["EUR", 7.82],
  ["GBP", 9.18],
  ["JPY", 0.047],
  ["TRY", 0.22],
  ["INR", 0.086],
  ["HKD", 0.92],
  ["TWD", 0.22],
  ["KRW", 0.0052],
  ["CAD", 5.19],
  ["AUD", 4.72],
  ["SGD", 5.58],
  ["THB", 0.21],
  ["BRL", 1.27],
];
for (const [currency, rate] of defaultRates) {
  insertDefaultRate.run(currency, rate, "内置参考值", initTimestamp);
}

export const backupTables = [
  "categories",
  "items",
  "history",
  "exchange_rates",
  "settings",
  "accounts",
  "payment_methods",
  "occurrences",
  "reminder_events",
  "notification_channels",
  "notification_deliveries",
] as const;

export function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  try {
    return JSON.parse(raw || "") as T;
  } catch {
    return fallback;
  }
}

export function withTransaction<T>(fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function getItem(id: string): ItemRow | undefined {
  return db.prepare("SELECT * FROM items WHERE id=?").get(id) as ItemRow | undefined;
}

function getRate(currency: string): { rate_to_cny: number } | undefined {
  return db.prepare("SELECT rate_to_cny FROM exchange_rates WHERE currency=?").get(currency) as
    | { rate_to_cny: number }
    | undefined;
}

function convertToCny(amount: number, currency: string): number {
  return Number((amount * (getRate(currency)?.rate_to_cny ?? 1)).toFixed(2));
}

function itemCnyAmount(item: ItemRow): number {
  if (item.custom_cny_amount !== null) return item.custom_cny_amount;
  const rate = item.custom_rate ?? getRate(item.currency)?.rate_to_cny ?? 1;
  return Number((item.amount * rate).toFixed(2));
}

function serializeStateSnapshot(item: ItemRow): string {
  return JSON.stringify({
    next_due_date: item.next_due_date,
    status: item.status,
    snoozed_until: item.snoozed_until,
    window_start_date: item.window_start_date,
  });
}

function ensureOccurrence(item: ItemRow): OccurrenceRow {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO occurrences
    (id,item_id,scheduled_date,status,created_at,updated_at) VALUES (?,?,?,'pending',?,?)`,
  ).run(crypto.randomUUID(), item.id, item.next_due_date, now, now);
  return db
    .prepare("SELECT * FROM occurrences WHERE item_id=? AND scheduled_date=?")
    .get(item.id, item.next_due_date) as unknown as OccurrenceRow;
}

interface ActionOptions {
  snoozeDays?: number;
  note?: string;
  actualAmount?: number | null;
  actualCurrency?: string | null;
  actualCnyAmount?: number | null;
  newDueDate?: string | null;
  requestId?: string;
  historyId?: string;
}

function recordHistoryEntry(
  item: ItemRow,
  action: string,
  groupId: string,
  occurrenceId: string,
  parentDue: string | null,
  options: ActionOptions,
): string {
  const actualAmount = options.actualAmount ?? item.amount;
  const actualCurrency = options.actualCurrency || item.currency;
  const actualCnyAmount = options.actualCnyAmount ?? convertToCny(actualAmount, actualCurrency);
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO history
    (id,item_id,action,scheduled_date,parent_due,amount,currency,cny_amount,note,created_at,
     occurrence_id,group_id,actual_amount,actual_currency,actual_cny_amount,previous_due_date,before_state)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    id,
    item.id,
    action,
    item.next_due_date,
    parentDue,
    item.amount,
    item.currency,
    itemCnyAmount(item),
    options.note || "",
    new Date().toISOString(),
    occurrenceId,
    groupId,
    actualAmount,
    actualCurrency,
    actualCnyAmount,
    item.next_due_date,
    serializeStateSnapshot(item),
  );
  return id;
}

function advanceItemSchedule(item: ItemRow, customNextDueDate?: string | null) {
  const now = new Date().toISOString();
  if (customNextDueDate) {
    db.prepare(
      "UPDATE items SET next_due_date=?,status='active',snoozed_until=NULL,updated_at=? WHERE id=?",
    ).run(customNextDueDate, now, item.id);
    return;
  }
  if (item.type === "one_time" || item.cycle_unit === "none") {
    db.prepare("UPDATE items SET status='completed',snoozed_until=NULL,updated_at=? WHERE id=?").run(
      now,
      item.id,
    );
    return;
  }
  if (item.cycle_mode === "calendar_month") {
    const start = firstDayOfMonth(addDays(item.next_due_date, 1));
    db.prepare(
      "UPDATE items SET next_due_date=?,window_start_date=?,snoozed_until=NULL,updated_at=? WHERE id=?",
    ).run(lastDayOfMonth(start), start, now, item.id);
    return;
  }
  if (item.cycle_mode === "rolling_window") {
    if (item.window_days > 0) {
      const nextDue = addCycle(
        item.next_due_date,
        item.cycle_unit,
        item.cycle_interval,
        item.anchor_day,
      );
      const windowStart = addDays(nextDue, -item.window_days);
      db.prepare(
        "UPDATE items SET next_due_date=?,window_start_date=?,snoozed_until=NULL,updated_at=? WHERE id=?",
      ).run(nextDue, windowStart, now, item.id);
      return;
    }
    const nextStart = addDays(item.next_due_date, 1);
    const anchor =
      item.cycle_unit === "month" || item.cycle_unit === "year" ? Number(nextStart.slice(-2)) : null;
    const nextEnd = addCycle(nextStart, item.cycle_unit, item.cycle_interval, anchor);
    db.prepare(
      "UPDATE items SET next_due_date=?,window_start_date=?,snoozed_until=NULL,updated_at=? WHERE id=?",
    ).run(nextEnd, nextStart, now, item.id);
    return;
  }
  const nextDue = addCycle(
    item.next_due_date,
    item.cycle_unit,
    item.cycle_interval,
    item.anchor_day,
  );
  db.prepare("UPDATE items SET next_due_date=?,snoozed_until=NULL,updated_at=? WHERE id=?").run(
    nextDue,
    now,
    item.id,
  );
}

function rollFlexibleItemToCurrentDate(item: ItemRow, today = todayInShanghai()): ItemRow {
  if (item.cycle_mode === "fixed") return item;
  const now = new Date().toISOString();

  if (item.cycle_mode === "calendar_month") {
    const currentStart = item.window_start_date || firstDayOfMonth(item.next_due_date);
    if (currentStart > today || (item.next_due_date >= today && item.window_start_date === currentStart)) {
      return item;
    }
    const newStart = firstDayOfMonth(today);
    const newEnd = lastDayOfMonth(today);
    db.prepare("UPDATE items SET next_due_date=?,window_start_date=?,updated_at=? WHERE id=?").run(
      newEnd,
      newStart,
      now,
      item.id,
    );
    return getItem(item.id) || item;
  }

  let windowStart = item.window_start_date || item.next_due_date;
  let dueDate = item.next_due_date;
  let changed = false;

  if (item.window_days > 0) {
    while (dueDate < today) {
      dueDate = addCycle(dueDate, item.cycle_unit, item.cycle_interval, item.anchor_day);
      changed = true;
    }
    windowStart = addDays(dueDate, -item.window_days);
    if (changed || item.window_start_date !== windowStart) {
      db.prepare("UPDATE items SET next_due_date=?,window_start_date=?,updated_at=? WHERE id=?").run(
        dueDate,
        windowStart,
        now,
        item.id,
      );
      return getItem(item.id) || item;
    }
    return item;
  }

  while (dueDate < today) {
    windowStart = addDays(dueDate, 1);
    const anchor =
      item.cycle_unit === "month" || item.cycle_unit === "year" ? Number(windowStart.slice(-2)) : null;
    dueDate = addCycle(windowStart, item.cycle_unit, item.cycle_interval, anchor);
    changed = true;
  }
  if (changed || item.window_start_date !== windowStart) {
    db.prepare("UPDATE items SET next_due_date=?,window_start_date=?,updated_at=? WHERE id=?").run(
      dueDate,
      windowStart,
      now,
      item.id,
    );
    return getItem(item.id) || item;
  }
  return item;
}

function finalizeHistoryAfterState(historyId: string, itemId: string) {
  const updated = getItem(itemId);
  db.prepare("UPDATE history SET next_due_date=?,after_state=? WHERE id=?").run(
    updated?.next_due_date || null,
    updated ? serializeStateSnapshot(updated) : null,
    historyId,
  );
}

function processAutomaticItem(itemId: string, groupId = crypto.randomUUID()) {
  let item = getItem(itemId);
  let guard = 0;

  while (
    item &&
    item.status === "active" &&
    item.type === "auto" &&
    item.next_due_date <= todayInShanghai() &&
    guard++ < 120
  ) {
    const requiredChildren = db
      .prepare("SELECT * FROM items WHERE parent_id=? AND required_for_parent=1 AND status!='trash'")
      .all(item.id) as unknown as ItemRow[];

    let resolution: "completed" | "skipped" | "blocked" = "completed";
    for (const child of requiredChildren) {
      const latestAction = db
        .prepare(
          `SELECT action FROM history
        WHERE item_id=? AND parent_due=? AND action IN ('completed','skipped') AND undone_at IS NULL
        ORDER BY created_at DESC LIMIT 1`,
        )
        .get(child.id, item.next_due_date) as { action: string } | undefined;
      if (!latestAction) {
        resolution = "blocked";
        break;
      }
      if (latestAction.action === "skipped") {
        resolution = "skipped";
      }
    }

    if (resolution === "blocked") break;

    const occurrence = ensureOccurrence(item);
    const outcome = resolution === "completed" ? "auto_renewed" : "skipped";
    const note =
      resolution === "completed"
        ? "前置任务已完成，系统默认扣款成功"
        : "前置任务已跳过，本期未续费";
    const historyId = recordHistoryEntry(item, outcome, groupId, String(occurrence.id), null, {
      note,
    });
    const now = new Date().toISOString();
    db.prepare(
      "UPDATE occurrences SET status=?,actual_amount=?,actual_currency=?,actual_cny_amount=?,completed_at=?,note=?,group_id=?,updated_at=? WHERE id=?",
    ).run(
      outcome,
      item.amount,
      item.currency,
      itemCnyAmount(item),
      now,
      note,
      groupId,
      now,
      occurrence.id,
    );
    advanceItemSchedule(item);
    finalizeHistoryAfterState(historyId, item.id);
    item = getItem(itemId);
  }
}

export function materializeReminderEvents() {
  const activeItems = db.prepare("SELECT * FROM items WHERE status='active'").all() as unknown as ItemRow[];
  const insertReminder = db.prepare(
    `INSERT OR IGNORE INTO reminder_events
    (id,item_id,scheduled_date,reminder_days,trigger_date,created_at) VALUES (?,?,?,?,?,?)`,
  );
  const now = new Date().toISOString();
  for (const item of activeItems) {
    ensureOccurrence(item);
    for (const days of safeJson<number[]>(item.reminders, [3, 1])) {
      insertReminder.run(
        crypto.randomUUID(),
        item.id,
        item.next_due_date,
        days,
        reminderTriggerDate(item.next_due_date, days),
        now,
      );
    }
  }
}

export function materializeAutomaticRenewals() {
  withTransaction(() => {
    const dueAutoItems = db
      .prepare("SELECT id FROM items WHERE type='auto' AND status='active' AND next_due_date<=?")
      .all(todayInShanghai()) as Array<{ id: string }>;
    for (const { id } of dueAutoItems) {
      processAutomaticItem(id);
    }
    materializeReminderEvents();
  });
}

export function syncFlexibleCycles() {
  withTransaction(() => {
    const flexItems = db
      .prepare("SELECT * FROM items WHERE status='active' AND cycle_mode!='fixed'")
      .all() as unknown as ItemRow[];
    for (const item of flexItems) {
      rollFlexibleItemToCurrentDate(item);
    }
  });
}

export function listActiveReminders(): ActiveReminderRow[] {
  return db
    .prepare(
      `SELECT reminder_events.*,items.name,items.icon,items.color,items.next_due_date,
      items.service_url,items.cycle_mode,items.window_start_date,items.window_days
    FROM reminder_events JOIN items ON items.id=reminder_events.item_id
    WHERE reminder_events.trigger_date<=? AND reminder_events.dismissed_at IS NULL
      AND reminder_events.scheduled_date=items.next_due_date AND items.status='active'
    ORDER BY reminder_events.trigger_date DESC`,
    )
    .all(todayInShanghai()) as unknown as ActiveReminderRow[];
}

export function dismissReminder(id: string) {
  db.prepare("UPDATE reminder_events SET dismissed_at=? WHERE id=?").run(
    new Date().toISOString(),
    id,
  );
}

function undoHistoryAction(itemId: string, historyId?: string) {
  const target = historyId
    ? (db
        .prepare("SELECT * FROM history WHERE id=? AND item_id=? AND undone_at IS NULL")
        .get(historyId, itemId) as HistoryRow | undefined)
    : (db
        .prepare(
          "SELECT * FROM history WHERE item_id=? AND undone_at IS NULL AND before_state IS NOT NULL ORDER BY created_at DESC LIMIT 1",
        )
        .get(itemId) as HistoryRow | undefined);

  if (!target) {
    throw new Error("没有可以撤销的操作");
  }

  const groupRows = target.group_id
    ? (db
        .prepare("SELECT * FROM history WHERE group_id=? AND undone_at IS NULL ORDER BY created_at DESC")
        .all(target.group_id) as unknown as HistoryRow[])
    : [target];

  const now = new Date().toISOString();
  for (const row of groupRows) {
    const beforeState = safeJson<{
      next_due_date: string;
      status: string;
      snoozed_until: string | null;
      window_start_date?: string | null;
    } | null>(row.before_state, null);

    if (beforeState) {
      db.prepare(
        "UPDATE items SET next_due_date=?,status=?,snoozed_until=?,window_start_date=?,updated_at=? WHERE id=?",
      ).run(
        beforeState.next_due_date,
        beforeState.status,
        beforeState.snoozed_until,
        beforeState.window_start_date ?? null,
        now,
        row.item_id,
      );
    }
    if (row.occurrence_id) {
      db.prepare(
        `UPDATE occurrences SET status='pending',actual_amount=NULL,actual_currency=NULL,
      actual_cny_amount=NULL,completed_at=NULL,note='',new_due_date=NULL,group_id=NULL,updated_at=? WHERE id=?`,
      ).run(now, row.occurrence_id);
    }
    db.prepare("UPDATE history SET undone_at=? WHERE id=?").run(now, row.id);
  }
  return { undone: groupRows.length };
}

export function performAction(itemId: string, action: string, options: ActionOptions = {}) {
  return withTransaction(() => {
    const existing = getItem(itemId);
    if (!existing) throw new Error("事项不存在");
    const item = rollFlexibleItemToCurrentDate(existing);
    if (!item) throw new Error("事项不存在");

    const now = new Date().toISOString();
    if (action === "undo") {
      return undoHistoryAction(itemId, options.historyId);
    }

    const statusMap: Record<string, string> = {
      pause: "paused",
      resume: "active",
      archive: "archived",
      trash: "trash",
      restore: "active",
    };
    if (action in statusMap) {
      db.prepare("UPDATE items SET status=?,updated_at=? WHERE id=?").run(
        statusMap[action],
        now,
        itemId,
      );
      return { status: statusMap[action] };
    }

    if (action === "snooze") {
      const snoozedUntil = addDays(todayInShanghai(), Math.max(1, options.snoozeDays || 1));
      db.prepare("UPDATE items SET snoozed_until=?,updated_at=? WHERE id=?").run(
        snoozedUntil,
        now,
        itemId,
      );
      return { snoozedUntil };
    }

    if (action !== "completed" && action !== "skipped") {
      throw new Error("不支持的操作");
    }

    if (
      item.cycle_mode === "rolling_window" &&
      item.window_start_date &&
      todayInShanghai() < item.window_start_date
    ) {
      throw new Error(`本周期尚未开始，${item.window_start_date} 起可领取`);
    }

    const occurrence = ensureOccurrence(item);
    if (occurrence.status !== "pending") {
      return { duplicate: true, occurrenceId: occurrence.id };
    }

    const parent = item.parent_id ? getItem(item.parent_id) : undefined;
    const parentDue = parent?.next_due_date || null;
    const groupId = options.requestId || crypto.randomUUID();
    const historyId = recordHistoryEntry(
      item,
      action,
      groupId,
      occurrence.id,
      parentDue,
      options,
    );

    const actualAmount = options.actualAmount ?? item.amount;
    const actualCurrency = options.actualCurrency || item.currency;
    const actualCnyAmount = options.actualCnyAmount ?? convertToCny(actualAmount, actualCurrency);

    db.prepare(
      `UPDATE occurrences SET status=?,actual_amount=?,actual_currency=?,actual_cny_amount=?,completed_at=?,
      note=?,new_due_date=?,group_id=?,updated_at=? WHERE id=?`,
    ).run(
      action,
      actualAmount,
      actualCurrency,
      actualCnyAmount,
      now,
      options.note || "",
      options.newDueDate || null,
      groupId,
      now,
      occurrence.id,
    );

    advanceItemSchedule(item, options.newDueDate);
    finalizeHistoryAfterState(historyId, item.id);
    if (parent) {
      processAutomaticItem(parent.id, groupId);
    }
    materializeReminderEvents();

    return { historyId, occurrenceId: occurrence.id, groupId };
  });
}

export function serializeItem(item: ItemRow): SerializedItem {
  const reminders = safeJson<number[]>(item.reminders, [3, 1]);
  const urgency = getUrgency(item.next_due_date, reminders, item.snoozed_until);
  const category = item.category_id
    ? (db
        .prepare("SELECT name,icon,color FROM categories WHERE id=?")
        .get(item.category_id) as { name: string; icon: string; color: string } | undefined)
    : undefined;
  const account = item.account_id
    ? (db
        .prepare("SELECT id,name,email,region,provider FROM accounts WHERE id=?")
        .get(item.account_id) as {
        id: string;
        name: string;
        email: string;
        region: string;
        provider: string;
      } | undefined)
    : null;
  const paymentMethod = item.payment_method_id
    ? (db
        .prepare("SELECT id,name,type,currency,last_four FROM payment_methods WHERE id=?")
        .get(item.payment_method_id) as {
        id: string;
        name: string;
        type: string;
        currency: string;
        last_four: string;
      } | undefined)
    : null;

  const children = db
    .prepare("SELECT id,name,required_for_parent,next_due_date,status FROM items WHERE parent_id=? AND status!='trash'")
    .all(item.id) as Array<{
    id: string;
    name: string;
    required_for_parent: number;
    next_due_date: string;
    status: string;
  }>;

  const completedRequiredChildren = children.filter(
    (child) =>
      child.required_for_parent &&
      db
        .prepare(
          `SELECT 1 FROM history
    WHERE item_id=? AND parent_due=? AND action='completed' AND undone_at IS NULL LIMIT 1`,
        )
        .get(child.id, item.next_due_date),
  ).length;

  const activeReminders = db
    .prepare(
      `SELECT id,reminder_days,trigger_date FROM reminder_events
    WHERE item_id=? AND scheduled_date=? AND trigger_date<=? AND dismissed_at IS NULL ORDER BY reminder_days DESC`,
    )
    .all(item.id, item.next_due_date, todayInShanghai()) as Array<{
    id: string;
    reminder_days: number;
    trigger_date: string;
  }>;

  const windowStartDate =
    item.window_start_date ||
    (item.cycle_mode === "calendar_month" ? firstDayOfMonth(item.next_due_date) : null);

  const cnyAmount = itemCnyAmount(item);

  return {
    ...item,
    required_for_parent: !!item.required_for_parent,
    include_in_stats: !!item.include_in_stats,
    privacy_mode: !!item.privacy_mode,
    tags: safeJson<string[]>(item.tags, []),
    reminders,
    category: category || null,
    account: account || null,
    payment_method: paymentMethod || null,
    cny_amount: cnyAmount,
    normalized_monthly_cny: Number(
      normalizedMonthlyAmount(cnyAmount, item.cycle_unit, item.cycle_interval).toFixed(2),
    ),
    urgency_status: urgency.status,
    remainingDays: urgency.remainingDays,
    child_count: children.length,
    required_child_count: children.filter((child) => child.required_for_parent).length,
    completed_required_child_count: completedRequiredChildren,
    active_reminders: activeReminders,
    cycle_mode: item.cycle_mode,
    window_start_date: windowStartDate,
    cycle_available:
      item.cycle_mode !== "rolling_window" ||
      !windowStartDate ||
      todayInShanghai() >= windowStartDate,
  };
}

export function getDashboardStats(items: SerializedItem[]): DashboardStats {
  const [year, month] = todayInShanghai().split("-").map(Number);
  const monthStart = `${year}-${String(month).padStart(2, "0")}-01`;
  const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const activeItems = items.filter((item) => item.status === "active");
  const actualRow = db
    .prepare(
      `SELECT COALESCE(SUM(actual_cny_amount),0) AS total FROM occurrences
    WHERE completed_at>=? AND completed_at<? AND status IN ('completed','auto_renewed')`,
    )
    .get(`${monthStart}T00:00:00.000Z`, `${addCycle(monthStart, "month", 1)}T00:00:00.000Z`) as {
    total: number;
  };

  return {
    dueSoon: activeItems.filter((item) => item.remainingDays >= 0 && item.remainingDays <= 7).length,
    overdue: activeItems.filter((item) => item.remainingDays < 0).length,
    plannedThisMonth: Number(
      activeItems
        .filter(
          (item) =>
            item.next_due_date >= monthStart &&
            item.next_due_date <= monthEnd &&
            item.include_in_stats,
        )
        .reduce((sum, item) => sum + item.cny_amount, 0)
        .toFixed(2),
    ),
    actualThisMonth: Number(actualRow.total.toFixed(2)),
    monthlyNormalized: Number(
      activeItems
        .filter((item) => item.include_in_stats)
        .reduce((sum, item) => sum + item.normalized_monthly_cny, 0)
        .toFixed(2),
    ),
    annualForecast: Number(
      activeItems
        .filter((item) => item.include_in_stats)
        .reduce((sum, item) => sum + 12 * item.normalized_monthly_cny, 0)
        .toFixed(2),
    ),
    active: activeItems.length,
  };
}

export function snapshotData() {
  return {
    format: "renewal-hub-backup",
    version: 2,
    exportedAt: new Date().toISOString(),
    data: Object.fromEntries(
      backupTables.map((table) => [table, db.prepare(`SELECT * FROM ${table}`).all()]),
    ),
  };
}

export function reorderRecords(
  table: "items" | "accounts" | "payment_methods",
  orderedIds: unknown,
  whereSql = "",
) {
  const requested = Array.isArray(orderedIds)
    ? orderedIds.map(String).filter(Boolean).slice(0, 1000)
    : [];
  const existing = (
    db.prepare(`SELECT id FROM ${table} ${whereSql} ORDER BY sort_order,id`).all() as Array<{
      id: string;
    }>
  ).map((row) => row.id);
  const existingSet = new Set(existing);
  const ordered = [
    ...requested.filter((id, index) => existingSet.has(id) && requested.indexOf(id) === index),
    ...existing.filter((id) => !requested.includes(id)),
  ];

  withTransaction(() => {
    const update = db.prepare(`UPDATE ${table} SET sort_order=?,updated_at=? WHERE id=?`);
    const now = new Date().toISOString();
    ordered.forEach((id, index) => update.run(index, now, id));
  });
}
