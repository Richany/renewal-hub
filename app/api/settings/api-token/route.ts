import { generateApiToken, getApiTokenStatus, revokeApiToken } from "@/lib/api-token";
import { requireSessionUser } from "@/lib/auth";
import { apiError, ok, readJson } from "@/lib/http";

export const runtime = "nodejs";

export async function GET() {
  try {
    await requireSessionUser();
    return ok(getApiTokenStatus());
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireSessionUser();
    const body = await readJson(request);
    if (body.action === "generate") {
      return ok(generateApiToken());
    }
    if (body.action === "revoke") {
      return ok({ status: revokeApiToken() });
    }
    throw new Error("不支持的操作");
  } catch (error) {
    return apiError(error);
  }
}
