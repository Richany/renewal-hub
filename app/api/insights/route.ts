import { requireUser } from "@/lib/auth";
import { addCycle, todayInShanghai } from "@/lib/cycles";
import { db, getDashboardStats, serializeItem } from "@/lib/db";
import { apiError, ok } from "@/lib/http";
import type { ItemRow } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  try {
    await requireUser();
    const items = (
      db.prepare("SELECT * FROM items WHERE status!='trash'").all() as unknown as ItemRow[]
    ).map(serializeItem);
    const today = todayInShanghai();
    const months = Array.from({ length: 12 }, (_v, idx) => {
      const start = addCycle(`${today.slice(0, 7)}-01`, "month", idx - 11);
      const end = addCycle(start, "month", 1);
      const row = db
        .prepare(
          `SELECT COALESCE(SUM(actual_cny_amount),0) AS actual FROM occurrences
        WHERE completed_at>=? AND completed_at<? AND status IN ('completed','auto_renewed')`,
        )
        .get(`${start}T00:00:00.000Z`, `${end}T00:00:00.000Z`) as { actual: number };
      return {
        month: start.slice(0, 7),
        actual: Number(row.actual.toFixed(2)),
      };
    });

    const upcoming = items
      .filter((item) => item.status === "active" && item.remainingDays >= 0 && item.remainingDays <= 365)
      .map((item) => ({
        id: item.id,
        name: item.name,
        date: item.next_due_date,
        cny: item.cny_amount,
        type: item.type,
      }));

    return ok({
      stats: getDashboardStats(items),
      months,
      upcoming,
    });
  } catch (error) {
    return apiError(error);
  }
}
