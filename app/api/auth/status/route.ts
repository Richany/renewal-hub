import { currentUser, hasAdmin } from "@/lib/auth";
import { apiError, ok } from "@/lib/http";

export const runtime = "nodejs";

export async function GET() {
  try {
    return ok({
      needsSetup: !hasAdmin(),
      user: await currentUser(),
    });
  } catch (error) {
    return apiError(error);
  }
}
