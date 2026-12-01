import { requireUser } from "@/lib/auth";
import {
  db,
  getDashboardStats,
  materializeAutomaticRenewals,
  materializeReminderEvents,
  serializeItem,
  syncFlexibleCycles,
} from "@/lib/db";
import { apiError, ok, readJson } from "@/lib/http";
import { cleanItemInput } from "@/lib/items";
import { refreshRates } from "@/lib/rates";
import type { ItemRow } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  try {
    await requireUser();
    await refreshRates(false).catch(() => undefined);
    syncFlexibleCycles();
    materializeAutomaticRenewals();
    materializeReminderEvents();

    const rows = db
      .prepare("SELECT * FROM items WHERE status!='trash' ORDER BY sort_order,next_due_date,name")
      .all() as unknown as ItemRow[];
    const items = rows.map(serializeItem);
    const stats = getDashboardStats(items);
    return ok({ items, stats });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireUser();
    const body = cleanItemInput(await readJson(request));
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const nextOrder = Number(
      (
        db.prepare("SELECT COALESCE(MAX(sort_order),-1)+1 AS value FROM items").get() as {
          value: number;
        }
      ).value,
    );

    db.prepare(
      `INSERT INTO items
      (id,name,type,category_id,parent_id,required_for_parent,amount,currency,include_in_stats,custom_rate,custom_cny_amount,account_email,account_id,payment_method_id,service_url,privacy_mode,notes,tags,icon,color,next_due_date,cycle_unit,cycle_interval,anchor_day,cycle_mode,window_start_date,window_days,sort_order,reminders,status,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'active',?,?)`,
    ).run(
      id,
      body.name,
      body.type,
      body.category_id,
      body.parent_id,
      body.required_for_parent,
      body.amount,
      body.currency,
      body.include_in_stats,
      body.custom_rate,
      body.custom_cny_amount,
      body.account_email,
      body.account_id,
      body.payment_method_id,
      body.service_url,
      body.privacy_mode,
      body.notes,
      body.tags,
      body.icon,
      body.color,
      body.next_due_date,
      body.cycle_unit,
      body.cycle_interval,
      body.anchor_day,
      body.cycle_mode,
      body.window_start_date,
      body.window_days,
      nextOrder,
      body.reminders,
      now,
      now,
    );

    return ok({ id }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
