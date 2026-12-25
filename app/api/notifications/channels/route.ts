import { requireSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, ok, readJson } from "@/lib/http";
import { publicNotificationChannel, readBarkConfig, sendBarkTest } from "@/lib/notifications";
import { enumValue, text } from "@/lib/validate";

export const runtime = "nodejs";

const PROVIDERS = ["web", "email", "telegram", "bark", "wecom", "webhook"] as const;

export async function GET() {
  try {
    await requireSessionUser();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO notification_channels
      (id,name,provider,enabled,config,created_at,updated_at) VALUES ('web-default','网页提醒','web',1,'{}',?,?)`,
    ).run(now, now);
    const channels = db
      .prepare("SELECT * FROM notification_channels ORDER BY provider,name")
      .all() as Array<{
      id: string;
      name: string;
      provider: string;
      enabled: number;
      config: string;
      created_at: string;
      updated_at: string;
    }>;
    return ok({
      channels: channels.map(publicNotificationChannel),
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireSessionUser();
    const body = await readJson(request);

    if (body.action === "test") {
      const id = text(body.id, 80);
      const channel = db
        .prepare("SELECT * FROM notification_channels WHERE id=?")
        .get(id) as
        | {
            id: string;
            name: string;
            provider: string;
            enabled: number;
            config: string;
            created_at: string;
            updated_at: string;
          }
        | undefined;
      if (!channel || channel.provider !== "bark") {
        throw new Error("请先保存 Bark 渠道");
      }
      await sendBarkTest(channel);
      return ok({ success: true });
    }

    const provider = enumValue(body.provider, PROVIDERS, "web");
    const name = text(body.name, 100) || provider;
    const id = text(body.id, 80) || crypto.randomUUID();
    const now = new Date().toISOString();
    const existing = db
      .prepare("SELECT config FROM notification_channels WHERE id=?")
      .get(id) as { config: string } | undefined;

    const barkConfig = provider === "bark" ? readBarkConfig(body.config, existing?.config) : null;
    if (provider === "bark" && body.enabled === true && !barkConfig?.key) {
      throw new Error("启用 Bark 前请先填写设备 Key");
    }

    const serializedConfig =
      provider === "bark"
        ? JSON.stringify(barkConfig)
        : typeof body.config === "object" && body.config
          ? JSON.stringify(body.config).slice(0, 5000)
          : "{}";

    db.prepare(
      `INSERT INTO notification_channels (id,name,provider,enabled,config,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,provider=excluded.provider,
      enabled=excluded.enabled,config=excluded.config,updated_at=excluded.updated_at`,
    ).run(id, name, provider, body.enabled === true ? 1 : 0, serializedConfig, now, now);

    return ok({ id });
  } catch (error) {
    return apiError(error);
  }
}
