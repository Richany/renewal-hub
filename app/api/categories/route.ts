import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, ok, readJson } from "@/lib/http";
import { colorText, text } from "@/lib/validate";

export const runtime = "nodejs";

export async function GET() {
  try {
    await requireUser();
    return ok({
      categories: db.prepare("SELECT * FROM categories ORDER BY sort_order,name").all(),
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireUser();
    const body = await readJson(request);
    const name = text(body.name, 80);
    if (!name) throw new Error("请输入分类名称");
    const id = crypto.randomUUID();
    const nextOrder = Number(
      (db.prepare("SELECT COALESCE(MAX(sort_order),0)+1 AS value FROM categories").get() as {
        value: number;
      }).value,
    );
    db.prepare(
      "INSERT INTO categories (id,name,icon,color,sort_order,created_at) VALUES (?,?,?,?,?,?)",
    ).run(
      id,
      name,
      text(body.icon || "box", 40),
      colorText(body.color),
      nextOrder,
      new Date().toISOString(),
    );
    return ok({ id }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
