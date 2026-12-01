import { logout } from "@/lib/auth";
import { ok } from "@/lib/http";

export const runtime = "nodejs";

export async function POST() {
  await logout();
  return ok({ success: true });
}
