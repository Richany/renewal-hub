import { revokeSession } from "@/lib/auth";
import { apiError, ok } from "@/lib/http";

export const runtime = "nodejs";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    return ok(await revokeSession(id));
  } catch (error) {
    return apiError(error);
  }
}
