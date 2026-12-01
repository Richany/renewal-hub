import { requireUser } from "@/lib/auth";
import { dismissReminder, listActiveReminders, materializeReminderEvents } from "@/lib/db";
import { apiError, ok, readJson } from "@/lib/http";
import { deliverDueReminderNotifications } from "@/lib/notifications";

export const runtime = "nodejs";

export async function GET() {
  try {
    await requireUser();
    materializeReminderEvents();
    void deliverDueReminderNotifications();
    return ok({ reminders: listActiveReminders() });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireUser();
    const body = await readJson(request);
    dismissReminder(String(body.id || ""));
    return ok({ success: true });
  } catch (error) {
    return apiError(error);
  }
}
