import { addCycle, addDays, firstDayOfMonth, lastDayOfMonth } from "./cycles.ts";
import { colorText, dateText, enumValue, numberValue, text, urlText } from "./validate.ts";
import type { CycleMode, CycleUnit, ItemType } from "./types.ts";

const ITEM_TYPES: readonly ItemType[] = ["auto", "manual", "task", "one_time"];
const CYCLE_UNITS: readonly CycleUnit[] = ["none", "day", "week", "month", "year"];
const CYCLE_MODES = ["fixed", "calendar_month", "rolling_window", "before_expiry"] as const;

export function cleanItemInput(input: Record<string, unknown>) {
  const name = text(input.name, 160);
  const type = enumValue(input.type, ITEM_TYPES, "manual");
  const baseDate = dateText(input.next_due_date);
  const cycleUnit = enumValue(input.cycle_unit, CYCLE_UNITS, "month");
  const rawMode = enumValue(input.cycle_mode, CYCLE_MODES, "fixed");
  const cycleMode: CycleMode = rawMode === "before_expiry" ? "rolling_window" : rawMode;

  if (!name) {
    throw new Error("请输入事项名称");
  }

  const reminders = Array.isArray(input.reminders)
    ? input.reminders
        .map(Number)
        .filter((n) => Number.isFinite(n) && n >= 0)
        .sort((a, b) => b - a)
    : [3, 1];

  const tags = Array.isArray(input.tags)
    ? input.tags.map(String).filter(Boolean).slice(0, 12)
    : String(input.tags || "")
        .split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 12);

  const rawInterval = Math.round(numberValue(input.cycle_interval, 1, 10_000));
  const cycleInterval = cycleMode === "calendar_month" ? 1 : rawInterval;
  const inputWindowStart = dateText(input.window_start_date, false);

  let nextDueDate = baseDate;
  let windowStartDate: string | null = null;
  let windowDays = 0;
  let anchorDay: number | null =
    cycleUnit === "month" || cycleUnit === "year" ? Number(baseDate.slice(-2)) : null;

  if (cycleMode === "calendar_month") {
    windowStartDate = firstDayOfMonth(baseDate);
    nextDueDate = lastDayOfMonth(baseDate);
    anchorDay = null;
  } else if (rawMode === "before_expiry") {
    if (cycleUnit === "none") {
      throw new Error("到期前窗口需要选择有效期周期");
    }
    windowDays = Math.round(
      input.window_days == null || input.window_days === ""
        ? 180
        : numberValue(input.window_days, 1, 3650),
    );
    windowStartDate = addDays(baseDate, -windowDays);
    anchorDay = cycleUnit === "month" || cycleUnit === "year" ? Number(baseDate.slice(-2)) : null;
  } else if (cycleMode === "rolling_window") {
    if (cycleUnit === "none") {
      throw new Error("滚动周期需要选择周期单位");
    }
    windowStartDate = inputWindowStart || baseDate;
    const windowAnchor =
      cycleUnit === "month" || cycleUnit === "year" ? Number(windowStartDate.slice(-2)) : null;
    anchorDay = null;
    nextDueDate = addCycle(windowStartDate, cycleUnit, cycleInterval, windowAnchor);
  }

  return {
    name,
    type,
    category_id: input.category_id ? String(input.category_id) : null,
    parent_id: input.parent_id ? String(input.parent_id) : null,
    required_for_parent: input.required_for_parent !== false ? 1 : 0,
    amount: Math.max(0, Number(input.amount) || 0),
    currency: String(input.currency || "CNY").toUpperCase().slice(0, 3),
    include_in_stats: input.include_in_stats !== false ? 1 : 0,
    custom_rate:
      input.custom_rate === "" || input.custom_rate == null
        ? null
        : Math.max(0, Number(input.custom_rate)),
    custom_cny_amount:
      input.custom_cny_amount === "" || input.custom_cny_amount == null
        ? null
        : Math.max(0, Number(input.custom_cny_amount)),
    account_email: text(input.account_email, 320),
    account_id: input.account_id ? text(input.account_id, 80) : null,
    payment_method_id: input.payment_method_id ? text(input.payment_method_id, 80) : null,
    service_url: urlText(input.service_url),
    privacy_mode: input.privacy_mode === true ? 1 : 0,
    notes: text(input.notes, 5000),
    tags: JSON.stringify(tags),
    icon: text(input.icon || "sparkles", 40),
    color: colorText(input.color),
    next_due_date: nextDueDate,
    cycle_unit: cycleUnit,
    cycle_interval: cycleInterval,
    anchor_day: anchorDay,
    cycle_mode: cycleMode,
    window_start_date: windowStartDate,
    window_days: windowDays,
    reminders: JSON.stringify(reminders.length ? reminders : [3, 1]),
  };
}
