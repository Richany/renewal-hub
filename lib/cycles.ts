import type { CycleUnit, UrgencyStatus } from "./types.ts";

export function todayInShanghai(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function daysBetween(fromDate: string, toDate: string): number {
  const start = Date.parse(`${fromDate}T12:00:00Z`);
  return Math.round((Date.parse(`${toDate}T12:00:00Z`) - start) / 86_400_000);
}

export function addDays(dateText: string, days: number): string {
  const d = new Date(`${dateText}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function firstDayOfMonth(dateText: string): string {
  const [year, month] = dateText.split("-").map(Number);
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

export function lastDayOfMonth(dateText: string): string {
  const [year, month] = dateText.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
}

export function addCycle(
  dateText: string,
  unit: CycleUnit,
  interval = 1,
  anchorDay?: number | null,
): string {
  if (unit === "none") return dateText;
  if (unit === "day") return addDays(dateText, interval);
  if (unit === "week") return addDays(dateText, 7 * interval);

  const [year, month, day] = dateText.split("-").map(Number);
  const targetDay = anchorDay || day;

  if (unit === "year") {
    const nextYear = year + interval;
    const maxDay = new Date(Date.UTC(nextYear, month, 0)).getUTCDate();
    return `${nextYear}-${String(month).padStart(2, "0")}-${String(Math.min(targetDay, maxDay)).padStart(2, "0")}`;
  }

  const totalMonths = 12 * year + (month - 1) + interval;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonthIndex = totalMonths % 12;
  const maxDay = new Date(Date.UTC(nextYear, nextMonthIndex + 1, 0)).getUTCDate();
  return `${nextYear}-${String(nextMonthIndex + 1).padStart(2, "0")}-${String(Math.min(targetDay, maxDay)).padStart(2, "0")}`;
}

export function getUrgency(
  nextDueDate: string,
  reminders: number[],
  snoozedUntil?: string | null,
): { status: UrgencyStatus; remainingDays: number } {
  const today = todayInShanghai();
  if (snoozedUntil && daysBetween(today, snoozedUntil) > 0) {
    return { status: "snoozed", remainingDays: daysBetween(today, nextDueDate) };
  }
  const remainingDays = daysBetween(today, nextDueDate);
  const soonWindow = Math.min(7, Math.max(0, ...reminders));
  return {
    status:
      remainingDays < 0
        ? "overdue"
        : remainingDays === 0
          ? "today"
          : remainingDays <= soonWindow
            ? "soon"
            : "normal",
    remainingDays,
  };
}

export function reminderTriggerDate(dueDate: string, reminderDays: number): string {
  return addDays(dueDate, -Math.max(0, Math.round(reminderDays)));
}

export function normalizedMonthlyAmount(amount: number, unit: CycleUnit, interval: number): number {
  const safeInterval = Math.max(1, interval);
  if (unit === "day") return (30 / safeInterval) * amount;
  if (unit === "week") return (52 / 12 / safeInterval) * amount;
  if (unit === "year") return amount / (12 * safeInterval);
  if (unit === "month") return amount / safeInterval;
  return 0;
}
