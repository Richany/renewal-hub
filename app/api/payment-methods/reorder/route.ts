import { requireUser } from "@/lib/auth";
import { reorderRecords } from "@/lib/db";
import { apiError, ok, readJson } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    await requireUser();
    const body = await readJson(request);
    reorderRecords("payment_methods", body.orderedIds);
    return ok({ success: true });
  } catch (error) {
    return apiError(error);
  }
}
