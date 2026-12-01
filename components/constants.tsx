"use client";

import {
  Activity,
  Box,
  CalendarDays,
  Cloud,
  Crown,
  Earth,
  Gift,
  History,
  LayoutDashboard,
  ListChecks,
  Server,
  Settings,
  Sparkles,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import packageJson from "../package.json";
import type { ItemType, SerializedItem, SortMode } from "@/lib/types";

export const APP_VERSION = `V${packageJson.version.split(".").slice(0, 2).join(".")}`;

export const CURRENCY_SYMBOLS: Record<string, string> = {
  CNY: "¥",
  USD: "$",
  EUR: "€",
  GBP: "£",
  JPY: "¥",
  TRY: "₺",
  INR: "₹",
  HKD: "HK$",
  TWD: "NT$",
  KRW: "₩",
  CAD: "C$",
  AUD: "A$",
  SGD: "S$",
  THB: "฿",
  BRL: "R$",
  MYR: "RM",
  PHP: "₱",
  IDR: "Rp",
  CHF: "CHF",
};

export const ICON_MAP: Record<string, LucideIcon> = {
  sparkles: Sparkles,
  crown: Crown,
  server: Server,
  globe: Earth,
  wallet: WalletCards,
  gift: Gift,
  box: Box,
  cloud: Cloud,
  calendar: CalendarDays,
  activity: Activity,
};

export const TYPE_LABELS: Record<ItemType, string> = {
  auto: "自动续费",
  manual: "手动续费",
  task: "周期任务",
  one_time: "一次性提醒",
};

export const TYPE_DESCRIPTIONS: Record<ItemType, string> = {
  auto: "系统按周期追踪，适合会自动扣款的订阅。",
  manual: "到期时由你确认续费，并记录实际支出。",
  task: "适合充值、领取、兑换等需要手动完成的周期任务；也支持每六个月发短信保号。",
  one_time: "只提醒一次；完成后不会自动生成下一期。",
};

export const HISTORY_ACTION_LABELS: Record<string, string> = {
  completed: "已完成",
  auto_renewed: "自动扣款成功",
  skipped: "已跳过",
};

export type NavTab = "dashboard" | "calendar" | "history" | "manage" | "settings";

export const NAV_TABS: Array<{ id: NavTab; label: string; icon: LucideIcon }> = [
  { id: "dashboard", label: "首页", icon: LayoutDashboard },
  { id: "calendar", label: "日历", icon: CalendarDays },
  { id: "history", label: "历史", icon: History },
  { id: "manage", label: "管理", icon: ListChecks },
  { id: "settings", label: "设置", icon: Settings },
];

export async function apiFetch<T = Record<string, unknown>>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: init?.body
      ? { "Content-Type": "application/json", ...init.headers }
      : init?.headers,
  });
  const payload = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(payload.error || "请求失败");
  }
  return payload;
}

export function localDateOffset(offsetDays = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function formatCnDate(dateStr: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(`${dateStr}T12:00:00`));
}

export function formatMoney(amount: number, currency = "CNY"): string {
  return `${CURRENCY_SYMBOLS[currency] || currency}${Number(amount || 0).toLocaleString("zh-CN", {
    maximumFractionDigits: 2,
  })}`;
}

export function formatRemainingDays(days: number): string {
  if (days < 0) return `已逾期 ${Math.abs(days)} 天`;
  if (days === 0) return "今天到期";
  return `剩余 ${days} 天`;
}

export function formatWindowRange(item: Pick<SerializedItem, "cycle_mode" | "window_start_date" | "next_due_date">): string {
  if (
    (item.cycle_mode === "calendar_month" || item.cycle_mode === "rolling_window") &&
    item.window_start_date
  ) {
    return `${formatCnDate(item.window_start_date)}—${formatCnDate(item.next_due_date)}`;
  }
  return formatCnDate(item.next_due_date);
}

export function windowLabel(
  item: Pick<SerializedItem, "cycle_mode" | "window_days" | "cycle_available">,
): string {
  if (item.cycle_mode === "calendar_month") return "自然月领取窗口";
  if (item.cycle_mode === "rolling_window" && item.window_days > 0) return "到期前续期窗口";
  if (item.cycle_mode === "rolling_window") {
    return item.cycle_available ? "本期领取窗口" : "下一领取窗口";
  }
  return "下次计划日期";
}

export function windowRuleHint(
  item: Pick<
    SerializedItem,
    "cycle_mode" | "window_days" | "cycle_available" | "window_start_date" | "next_due_date"
  >,
): string {
  if (item.cycle_mode === "calendar_month") {
    return item.window_start_date
      ? `${formatCnDate(item.window_start_date)}—${formatCnDate(item.next_due_date)} 内任意一天完成`
      : "本月内完成一次";
  }
  if (item.cycle_mode === "rolling_window") {
    if (item.window_days > 0) {
      if (!item.cycle_available && item.window_start_date) {
        return `${formatCnDate(item.window_start_date)} 起可续期`;
      }
      if (item.window_start_date) {
        return `${formatCnDate(item.window_start_date)}—${formatCnDate(item.next_due_date)} 内任意一天完成，完成后顺延下一期`;
      }
      return "到期前窗口内完成一次";
    }
    if (!item.cycle_available && item.window_start_date) {
      return `${formatCnDate(item.window_start_date)} 起可领取`;
    }
    if (item.window_start_date) {
      return `${formatCnDate(item.window_start_date)}—${formatCnDate(item.next_due_date)} 内一次`;
    }
    return "按滚动窗口领取";
  }
  return "到期时处理";
}

export function sortNamedEntries<T extends { name: string; sort_order?: number }>(
  entries: T[],
  mode: SortMode,
): T[] {
  return [...entries].sort((a, b) =>
    mode === "automatic"
      ? a.name.localeCompare(b.name, "zh-CN")
      : (a.sort_order || 0) - (b.sort_order || 0) || a.name.localeCompare(b.name, "zh-CN"),
  );
}

export function ServiceIcon({ name, size = 18 }: { name: string; size?: number }) {
  const Icon = ICON_MAP[name] || Sparkles;
  return <Icon size={size} />;
}
