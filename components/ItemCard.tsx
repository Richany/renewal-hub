"use client";

import {
  Bell,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Zap,
} from "lucide-react";
import type { DragEvent } from "react";
import type { SerializedItem } from "@/lib/types";
import {
  ServiceIcon,
  TYPE_LABELS,
  formatCnDate,
  formatMoney,
  formatRemainingDays,
  formatWindowRange,
  windowLabel,
  windowRuleHint,
} from "./constants";

export function ItemCard({
  item,
  privacy,
  onOpen,
  onComplete,
  onMoveUp,
  onMoveDown,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  isDragging = false,
  isDragOver = false,
}: {
  item: SerializedItem;
  privacy: boolean;
  onOpen: () => void;
  onComplete: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onDragStart?: (event: DragEvent<HTMLElement>) => void;
  onDragOver?: (event: DragEvent<HTMLElement>) => void;
  onDrop?: (event: DragEvent<HTMLElement>) => void;
  onDragEnd?: () => void;
  isDragging?: boolean;
  isDragOver?: boolean;
}) {
  const hidden = privacy || item.privacy_mode;

  const bannerInfo =
    item.cycle_mode !== "fixed"
      ? { label: windowLabel(item), value: formatWindowRange(item) }
      : item.reminders.length
        ? { label: "提醒节点", value: item.reminders.map((d) => `${d}天前`).join("、") }
        : { label: "周期规则", value: "固定日期周期" };

  const dueSubtext =
    item.cycle_mode === "calendar_month"
      ? item.window_start_date
        ? `${formatCnDate(item.window_start_date)}—${formatCnDate(item.next_due_date)} 内完成`
        : "本月完成一次"
      : item.cycle_mode === "rolling_window"
        ? !item.cycle_available && item.window_start_date
          ? `${formatCnDate(item.window_start_date)} 起可领取`
          : item.window_start_date
            ? `${formatCnDate(item.window_start_date)}—${formatCnDate(item.next_due_date)} 内完成`
            : item.window_days > 0
              ? "到期前完成"
              : "按窗口领取"
        : "到期处理";

  return (
    <article
      className={`item-card glass-panel ${item.urgency_status} ${isDragging ? "is-dragging" : ""} ${isDragOver ? "is-drag-over" : ""}`}
      draggable={!!onDrop}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
    >
      <button className="card-main" onClick={onOpen} aria-label={`查看 ${item.name}`}>
        <span
          className="service-icon"
          style={{ color: item.color, background: `${item.color}18` }}
        >
          <ServiceIcon name={item.icon} />
        </span>
        <span className="card-copy">
          <span className="card-title-row">
            <strong>{item.name}</strong>
            {item.active_reminders.length > 0 && (
              <em className="reminder-chip">
                <Bell size={11} />
                {item.active_reminders[0].reminder_days}天提醒
              </em>
            )}
          </span>
          <small>
            {item.category?.name || TYPE_LABELS[item.type]} ·{" "}
            {item.cycle_mode === "calendar_month"
              ? "自然月领取"
              : item.cycle_mode === "rolling_window"
                ? "滚动窗口"
                : "固定日期"}
          </small>
        </span>
        <span className="card-due">
          <strong>{formatRemainingDays(item.remainingDays)}</strong>
          <small>{dueSubtext}</small>
        </span>
      </button>

      <div className="card-facts">
        <span>
          <small>{windowLabel(item)}</small>
          <strong>{formatWindowRange(item)}</strong>
        </span>
        <span>
          <small>金额</small>
          <strong>{hidden ? "••••••" : item.amount ? formatMoney(item.amount, item.currency) : "无需付费"}</strong>
        </span>
        <span className="account-fact">
          <small>账号</small>
          <strong title={hidden ? undefined : item.account?.name || item.account_email || undefined}>
            {hidden ? "隐私模式" : item.account?.name || item.account_email || "未关联账号"}
          </strong>
        </span>
      </div>

      <div className="cycle-window-banner">
        {item.cycle_mode === "fixed" ? (
          <Bell size={14} aria-hidden="true" />
        ) : (
          <CalendarDays size={14} aria-hidden="true" />
        )}
        <span>
          <small>{bannerInfo.label}</small>
          <strong>{bannerInfo.value}</strong>
        </span>
      </div>

      <div className="card-footer">
        <div className="card-progress">
          {item.required_child_count > 0 && (
            <span
              className={
                item.completed_required_child_count === item.required_child_count
                  ? "ok-text"
                  : "warn-text"
              }
            >
              <Zap size={12} />
              {item.completed_required_child_count}/{item.required_child_count} 前置任务
            </span>
          )}
        </div>
        <div className="card-actions">
          {(onMoveUp || onMoveDown) && (
            <span className="sort-actions" aria-label="调整事项顺序">
              <button
                className="icon-button"
                onClick={(event) => {
                  event.stopPropagation();
                  onMoveUp?.();
                }}
                disabled={!onMoveUp}
                title="上移"
                aria-label="上移事项"
              >
                <ChevronUp size={14} />
              </button>
              <button
                className="icon-button"
                onClick={(event) => {
                  event.stopPropagation();
                  onMoveDown?.();
                }}
                disabled={!onMoveDown}
                title="下移"
                aria-label="下移事项"
              >
                <ChevronDown size={14} />
              </button>
            </span>
          )}
          {item.service_url && (
            <a
              href={item.service_url}
              target="_blank"
              rel="noreferrer"
              onClick={(event) => event.stopPropagation()}
            >
              <ExternalLink size={12} />
              前往服务
            </a>
          )}
          {item.type !== "auto" && item.status === "active" && (
            <button
              className="quick-check"
              onClick={onComplete}
              disabled={!item.cycle_available}
              title={item.cycle_available ? undefined : windowRuleHint(item)}
            >
              <Check size={14} />
              {item.cycle_available ? "完成" : "等待周期"}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
