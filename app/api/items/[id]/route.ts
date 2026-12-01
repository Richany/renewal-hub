import { requireUser } from "@/lib/auth";
import { db, getItem, serializeItem, syncFlexibleCycles } from "@/lib/db";
import { apiError, ok, readJson } from "@/lib/http";
import { cleanItemInput } from "@/lib/items";
import type { ItemRow } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireUser();
    const { id } = await context.params;
    syncFlexibleCycles();
    const item = getItem(id);
    if (!item) throw new Error("事项不存在");

    const history = db
      .prepare("SELECT * FROM history WHERE item_id=? ORDER BY created_at DESC LIMIT 100")
      .all(id);
    const occurrences = db
      .prepare("SELECT * FROM occurrences WHERE item_id=? ORDER BY scheduled_date DESC LIMIT 100")
      .all(id);
    const children = db
      .prepare("SELECT * FROM items WHERE parent_id=? AND status!='trash' ORDER BY next_due_date")
      .all(id) as unknown as ItemRow[];

    return ok({
      item: serializeItem(item),
      history,
      occurrences,
      children: children.map(serializeItem),
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireUser();
    const { id } = await context.params;
    if (!getItem(id)) throw new Error("事项不存在");
    const body = cleanItemInput(await readJson(request));
    db.prepare(
      `UPDATE items SET
      name=?,type=?,category_id=?,parent_id=?,required_for_parent=?,amount=?,currency=?,include_in_stats=?,custom_rate=?,custom_cny_amount=?,
      account_email=?,account_id=?,payment_method_id=?,service_url=?,privacy_mode=?,notes=?,tags=?,icon=?,color=?,next_due_date=?,cycle_unit=?,cycle_interval=?,anchor_day=?,cycle_mode=?,window_start_date=?,window_days=?,reminders=?,updated_at=? WHERE id=?`,
    ).run(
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
      body.reminders,
      new Date().toISOString(),
      id,
    );
    return ok({ success: true });
  } catch (error) {
    return apiError(error);
  }
}
