import { requireUser } from "@/lib/auth";
import { db, serializeItem } from "@/lib/db";
import { apiError, ok } from "@/lib/http";
import type { ItemRow } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  try {
    await requireUser();
    const items = (
      db.prepare("SELECT * FROM items WHERE status='trash' ORDER BY updated_at DESC").all() as unknown as ItemRow[]
    ).map(serializeItem);
    return ok({ items });
  } catch (error) {
    return apiError(error);
  }
}
