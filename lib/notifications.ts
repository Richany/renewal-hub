import { daysBetween, todayInShanghai } from "./cycles.ts";
import { db, listActiveReminders, safeJson } from "./db.ts";
import type { ActiveReminderRow, NotificationChannelPublic } from "./types.ts";

const DEFAULT_BARK_BASE_URL = "https://api.day.app";

interface BarkConfig {
  baseUrl: string;
  key: string;
  group: string;
  sound: string;
  icon: string;
}

interface ChannelRow {
  id: string;
  name: string;
  provider: string;
  enabled: number;
  config: string;
  created_at: string;
  updated_at: string;
}

function parseConfigObj(raw: unknown): Record<string, unknown> {
  if (typeof raw === "object" && raw !== null) {
    return raw as Record<string, unknown>;
  }
  return safeJson<Record<string, unknown>>(String(raw || ""), {});
}

function normalizeBarkBaseUrl(rawUrl: unknown): string {
  const candidate = String(rawUrl || DEFAULT_BARK_BASE_URL).trim().slice(0, 1000);
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error("Bark 服务地址必须是有效的 http 或 https 地址");
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Bark 服务地址必须是 http 或 https 地址");
  }
  return parsed.toString().replace(/\/+$/, "");
}

export function readBarkConfig(nextConfig: unknown, existingConfig?: unknown): BarkConfig {
  const next = parseConfigObj(nextConfig);
  const prev = parseConfigObj(existingConfig);
  const key = String(next.key || prev.key || "").trim().slice(0, 500);
  return {
    baseUrl: normalizeBarkBaseUrl(next.baseUrl || prev.baseUrl || DEFAULT_BARK_BASE_URL),
    key,
    group: String(next.group || prev.group || "Renewal Hub").trim().slice(0, 100),
    sound: String(next.sound || prev.sound || "").trim().slice(0, 100),
    icon: String(next.icon || prev.icon || "").trim().slice(0, 1000),
  };
}

export function publicNotificationChannel(channel: ChannelRow): NotificationChannelPublic {
  if (channel.provider !== "bark") {
    return { ...channel, config: {} };
  }
  const bark = readBarkConfig(channel.config);
  return {
    ...channel,
    config: {
      baseUrl: bark.baseUrl,
      group: bark.group,
      sound: bark.sound,
      icon: bark.icon,
      keyConfigured: !!bark.key,
    },
  };
}

async function sendBarkPush(
  config: BarkConfig,
  payload: { title: string; body: string; group?: string; url?: string },
) {
  if (!config.key) {
    throw new Error("请先填写 Bark Key");
  }
  const response = await fetch(`${config.baseUrl}/push`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      device_key: config.key,
      title: payload.title,
      body: payload.body,
      group: payload.group || config.group || "Renewal Hub",
      ...(config.sound ? { sound: config.sound } : {}),
      ...(config.icon ? { icon: config.icon } : {}),
      ...(payload.url ? { url: payload.url } : {}),
    }),
    signal: AbortSignal.timeout(10_000),
  });

  const textBody = await response.text();
  let parsed: { code?: number; message?: string } = {};
  try {
    parsed = JSON.parse(textBody) as { code?: number; message?: string };
  } catch {
    // non-json response
  }

  if (!response.ok || (parsed.code != null && parsed.code !== 200)) {
    throw new Error(parsed.message || `Bark 返回 HTTP ${response.status}`);
  }
}

export async function sendBarkTest(channel: ChannelRow) {
  const config = readBarkConfig(channel.config);
  await sendBarkPush(config, {
    title: "Bark 已连接",
    body: "续期面板测试推送正常，之后的提醒会通过这里发送。",
    group: config.group || "Renewal Hub",
  });
}

function buildReminderPushPayload(reminder: ActiveReminderRow) {
  const remaining = daysBetween(todayInShanghai(), reminder.scheduled_date);
  const statusLine =
    remaining < 0
      ? `已逾期 ${Math.abs(remaining)} 天`
      : remaining === 0
        ? "今天需要处理"
        : `剩余 ${remaining} 天`;
  const ruleLine =
    reminder.cycle_mode === "calendar_month"
      ? "本自然月内任意一天完成"
      : reminder.cycle_mode === "rolling_window" && reminder.window_days
        ? `到期前 ${reminder.window_days} 天内完成`
        : "按计划日期处理";

  return {
    title: remaining <= 0 ? `需要处理：${reminder.name}` : `续期提醒：${reminder.name}`,
    body: `${statusLine}\n计划日期：${reminder.scheduled_date}\n${ruleLine}`,
    url: reminder.service_url || undefined,
  };
}

export async function deliverDueReminderNotifications() {
  const channels = db
    .prepare("SELECT * FROM notification_channels WHERE provider='bark' AND enabled=1")
    .all() as unknown as ChannelRow[];
  if (!channels.length) return;

  const reminders = listActiveReminders();
  if (!reminders.length) return;

  const insertAttempt = db.prepare(
    `INSERT OR IGNORE INTO notification_deliveries
    (id,reminder_event_id,channel_id,last_attempt_at,error) VALUES (?,?,?,?,?)`,
  );
  const markSent = db.prepare(
    "UPDATE notification_deliveries SET sent_at=?,last_attempt_at=?,error='' WHERE reminder_event_id=? AND channel_id=?",
  );
  const markError = db.prepare(
    "UPDATE notification_deliveries SET last_attempt_at=?,error=? WHERE reminder_event_id=? AND channel_id=?",
  );

  for (const channel of channels) {
    const config = readBarkConfig(channel.config);
    if (!config.key) continue;

    for (const reminder of reminders) {
      const existing = db
        .prepare(
          "SELECT sent_at FROM notification_deliveries WHERE reminder_event_id=? AND channel_id=?",
        )
        .get(reminder.id, channel.id) as { sent_at: string | null } | undefined;

      if (existing?.sent_at) continue;

      const attemptAt = new Date().toISOString();
      insertAttempt.run(crypto.randomUUID(), reminder.id, channel.id, attemptAt, "");

      try {
        await sendBarkPush(config, buildReminderPushPayload(reminder));
        markSent.run(new Date().toISOString(), attemptAt, reminder.id, channel.id);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Bark 推送失败";
        markError.run(new Date().toISOString(), message.slice(0, 500), reminder.id, channel.id);
        console.warn(`[Renewal Hub] Bark notification failed for ${channel.id}:`, message);
      }
    }
  }
}
