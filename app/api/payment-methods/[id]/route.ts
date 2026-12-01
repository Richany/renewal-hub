import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, ok, readJson } from "@/lib/http";
import { enumValue, text } from "@/lib/validate";

export const runtime = "nodejs";

const PAYMENT_TYPES = ["card", "gift_card", "balance", "alipay", "wechat", "paypal", "other"] as const;

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireUser();
    const { id } = await context.params;
    const body = await readJson(request);
    const name = text(body.name, 120);
    if (!name) throw new Error("请输入支付方式名称");
    db.prepare(
      "UPDATE payment_methods SET name=?,type=?,currency=?,last_four=?,notes=?,updated_at=? WHERE id=?",
    ).run(
      name,
      enumValue(body.type, PAYMENT_TYPES, "other"),
      text(body.currency || "CNY", 3).toUpperCase(),
      text(body.last_four, 4),
      text(body.notes, 2000),
      new Date().toISOString(),
      id,
    );
    return ok({ success: true });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireUser();
    const { id } = await context.params;
    db.prepare("UPDATE items SET payment_method_id=NULL WHERE payment_method_id=?").run(id);
    db.prepare("DELETE FROM payment_methods WHERE id=?").run(id);
    return ok({ success: true });
  } catch (error) {
    return apiError(error);
  }
}
