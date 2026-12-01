import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, ok, readJson } from "@/lib/http";
import { enumValue, text } from "@/lib/validate";

export const runtime = "nodejs";

const PAYMENT_TYPES = ["card", "gift_card", "balance", "alipay", "wechat", "paypal", "other"] as const;

export async function GET() {
  try {
    await requireUser();
    return ok({
      paymentMethods: db.prepare("SELECT * FROM payment_methods ORDER BY sort_order,name").all(),
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireUser();
    const body = await readJson(request);
    const name = text(body.name, 120);
    if (!name) throw new Error("请输入支付方式名称");
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const nextOrder = Number(
      (
        db.prepare("SELECT COALESCE(MAX(sort_order),-1)+1 AS value FROM payment_methods").get() as {
          value: number;
        }
      ).value,
    );
    db.prepare(
      `INSERT INTO payment_methods (id,name,type,currency,last_four,notes,sort_order,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?)`,
    ).run(
      id,
      name,
      enumValue(body.type, PAYMENT_TYPES, "other"),
      text(body.currency || "CNY", 3).toUpperCase(),
      text(body.last_four, 4),
      text(body.notes, 2000),
      nextOrder,
      now,
      now,
    );
    return ok({ id }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
