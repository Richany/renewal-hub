import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, ok, readJson } from "@/lib/http";
import { text } from "@/lib/validate";

export const runtime = "nodejs";

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireUser();
    const { id } = await context.params;
    const body = await readJson(request);
    const name = text(body.name, 120);
    if (!name) throw new Error("请输入账号名称");
    db.prepare(
      "UPDATE accounts SET name=?,email=?,region=?,provider=?,notes=?,updated_at=? WHERE id=?",
    ).run(
      name,
      text(body.email, 320),
      text(body.region, 80),
      text(body.provider, 100),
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
    db.prepare("UPDATE items SET account_id=NULL WHERE account_id=?").run(id);
    db.prepare("DELETE FROM accounts WHERE id=?").run(id);
    return ok({ success: true });
  } catch (error) {
    return apiError(error);
  }
}
