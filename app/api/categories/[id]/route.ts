import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, ok, readJson } from "@/lib/http";
import { colorText, numberValue, text } from "@/lib/validate";

export const runtime = "nodejs";

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireUser();
    const { id } = await context.params;
    const body = await readJson(request);
    const name = text(body.name, 80);
    if (!name) throw new Error("请输入分类名称");
    db.prepare("UPDATE categories SET name=?,icon=?,color=?,sort_order=? WHERE id=?").run(
      name,
      text(body.icon || "box", 40),
      colorText(body.color),
      numberValue(body.sort_order, 0, 10_000),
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
    db.prepare("UPDATE items SET category_id=NULL WHERE category_id=?").run(id);
    db.prepare("DELETE FROM categories WHERE id=?").run(id);
    return ok({ success: true });
  } catch (error) {
    return apiError(error);
  }
}
