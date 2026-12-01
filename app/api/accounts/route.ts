import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, ok, readJson } from "@/lib/http";
import { text } from "@/lib/validate";

export const runtime = "nodejs";

export async function GET() {
  try {
    await requireUser();
    return ok({
      accounts: db.prepare("SELECT * FROM accounts ORDER BY sort_order,name").all(),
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
    if (!name) throw new Error("请输入账号名称");
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const nextOrder = Number(
      (db.prepare("SELECT COALESCE(MAX(sort_order),-1)+1 AS value FROM accounts").get() as {
        value: number;
      }).value,
    );
    db.prepare(
      `INSERT INTO accounts (id,name,email,region,provider,notes,sort_order,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?)`,
    ).run(
      id,
      name,
      text(body.email, 320),
      text(body.region, 80),
      text(body.provider, 100),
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
