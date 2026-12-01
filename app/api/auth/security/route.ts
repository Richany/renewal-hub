import { revokeOtherSessions, securityOverview } from "@/lib/auth";
import { apiError, ok, readJson } from "@/lib/http";

export const runtime = "nodejs";

export async function GET() {
  try {
    return ok(await securityOverview());
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    if (body.action !== "revoke_others") {
      throw new Error("不支持的操作");
    }
    return ok(await revokeOtherSessions());
  } catch (error) {
    return apiError(error);
  }
}
