"use client";

import { CalendarDays } from "lucide-react";
import { useMemo } from "react";
import type { SerializedItem } from "@/lib/types";
import {
  ServiceIcon,
  TYPE_LABELS,
  formatMoney,
  formatRemainingDays,
} from "./constants";
import { PageTitle } from "./ui";

export function CalendarView({
  items,
  privacy,
  onOpen,
}: {
  items: SerializedItem[];
  privacy: boolean;
  onOpen: (id: string) => void;
}) {
  const monthGroups = useMemo(() => {
    const groups = new Map<string, SerializedItem[]>();
    for (const item of items) {
      if (item.status !== "active") continue;
      const monthKey = item.next_due_date.slice(0, 7);
      const list = groups.get(monthKey) || [];
      list.push(item);
      groups.set(monthKey, list);
    }
    return [...groups.entries()]
      .map(
        ([month, groupItems]) =>
          [
            month,
            [...groupItems].sort(
              (a, b) =>
                a.remainingDays - b.remainingDays ||
                a.next_due_date.localeCompare(b.next_due_date) ||
                a.name.localeCompare(b.name, "zh-CN") ||
                a.id.localeCompare(b.id),
            ),
          ] as const,
      )
      .sort(([a], [b]) => a.localeCompare(b));
  }, [items]);

  return (
    <section className="page-section">
      <PageTitle title="续期日历" subtitle="按月份查看未来到期、领取和充值安排" />
      <div className="timeline">
        {monthGroups.map(([month, groupItems]) => (
          <section key={month} className="month-group">
            <header>
              <CalendarDays size={17} />
              <h3>{month.replace("-", " 年 ")} 月</h3>
              <span>{groupItems.length} 项</span>
            </header>
            {groupItems.map((item) => (
              <button
                key={item.id}
                className="timeline-row glass-panel"
                onClick={() => onOpen(item.id)}
              >
                <time>{item.next_due_date.slice(-2)}</time>
                <span
                  className="service-icon small"
                  style={{ color: item.color, background: `${item.color}18` }}
                >
                  <ServiceIcon name={item.icon} size={15} />
                </span>
                <span>
                  <strong>{item.name}</strong>
                  <small>
                    {TYPE_LABELS[item.type]} · {formatRemainingDays(item.remainingDays)}
                  </small>
                </span>
                <em>
                  {privacy
                    ? "••••"
                    : item.amount
                      ? formatMoney(item.amount, item.currency)
                      : "任务"}
                </em>
              </button>
            ))}
          </section>
        ))}
      </div>
    </section>
  );
}
