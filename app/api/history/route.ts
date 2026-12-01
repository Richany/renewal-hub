import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, ok } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    await requireUser();
    const url = new URL(request.url);
    const query = `%${(url.searchParams.get("q") || "").slice(0, 100)}%`;
    const action = (url.searchParams.get("action") || "").slice(0, 40);
    const history = db
      .prepare(
        `SELECT history.*,items.name AS item_name,items.icon,items.color
      FROM history JOIN items ON items.id=history.item_id
      WHERE (?='' OR history.action=?) AND (?='%%' OR items.name LIKE ? OR history.note LIKE ?)
      ORDER BY history.created_at DESC LIMIT 500`,
      )
      .all(action, action, query, query, query);
    return ok({ history });
  } catch (error) {
    return apiError(error);
  }
}
