import { requireUser } from "@/lib/auth";
import { performAction } from "@/lib/db";
import { apiError, ok, readJson } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireUser();
    const { id } = await context.params;
    const body = await readJson(request);
    const result = performAction(id, String(body.action || ""), {
      snoozeDays: Number(body.snoozeDays) || 1,
      note: String(body.note || ""),
      actualAmount: body.actualAmount == null ? null : Number(body.actualAmount),
      actualCurrency: body.actualCurrency == null ? null : String(body.actualCurrency),
      actualCnyAmount: body.actualCnyAmount == null ? null : Number(body.actualCnyAmount),
      newDueDate: body.newDueDate == null ? null : String(body.newDueDate),
      requestId: body.requestId == null ? undefined : String(body.requestId),
      historyId: body.historyId == null ? undefined : String(body.historyId),
    });
    return ok({ success: true, result });
  } catch (error) {
    return apiError(error);
  }
}
