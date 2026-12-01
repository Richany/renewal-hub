import { requireUser } from "@/lib/auth";
import { apiError, ok } from "@/lib/http";
import { listRates, refreshRates } from "@/lib/rates";

export const runtime = "nodejs";

export async function GET() {
  try {
    await requireUser();
    return ok({ rates: listRates() });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST() {
  try {
    await requireUser();
    await refreshRates(true);
    return ok({ rates: listRates() });
  } catch (error) {
    return apiError(error);
  }
}
