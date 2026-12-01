import { createAdmin, requestMeta } from "@/lib/auth";
import { apiError, ok, readJson } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const user = await createAdmin(
      String(body.username || ""),
      String(body.password || ""),
      requestMeta(request),
    );
    return ok({ user });
  } catch (error) {
    return apiError(error);
  }
}
