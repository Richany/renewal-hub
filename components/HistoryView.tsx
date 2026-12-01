"use client";

import { Check, RefreshCw, Search, Undo2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { HistoryRow } from "@/lib/types";
import {
  HISTORY_ACTION_LABELS,
  apiFetch,
  formatCnDate,
  formatMoney,
} from "./constants";
import { EmptyState, PageTitle, SelectControl } from "./ui";

export function HistoryView({
  onUndo,
}: {
  onUndo: (row: HistoryRow) => Promise<void>;
}) {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [query, setQuery] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [loading, setLoading] = useState(true);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiFetch<{ history: HistoryRow[] }>(
        `/api/history?q=${encodeURIComponent(query)}&action=${actionFilter}`,
      );
      setRows(result.history);
    } finally {
      setLoading(false);
    }
  }, [query, actionFilter]);

  useEffect(() => {
    const timer = setTimeout(
      () => {
        void loadHistory();
      },
      query || actionFilter ? 120 : 0,
    );
    return () => clearTimeout(timer);
  }, [loadHistory, query, actionFilter]);

  return (
    <section className="page-section">
      <PageTitle title="全部历史" subtitle="完成、自动扣款、跳过和撤销记录都集中在这里" />
      <div className="filterbar glass-panel">
        <label className="searchbox">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索事项或备注"
          />
        </label>
        <SelectControl
          value={actionFilter}
          ariaLabel="历史操作筛选"
          onChange={setActionFilter}
          options={[
            { value: "", label: "全部操作" },
            { value: "completed", label: "已完成" },
            { value: "auto_renewed", label: "自动扣款" },
            { value: "skipped", label: "已跳过" },
          ]}
        />
      </div>

      <div className="history-table glass-panel" aria-busy={loading}>
        {loading && !rows.length ? (
          <div className="loading-block">
            <RefreshCw className="spin" size={16} />
            正在读取历史
          </div>
        ) : rows.length ? (
          rows.map((row) => (
            <div
              key={row.id}
              className={`history-line ${row.undone_at ? "is-undone" : ""}`}
            >
              <span className="history-mark">
                <Check size={13} />
              </span>
              <div>
                <strong>{row.item_name}</strong>
                <small>
                  {HISTORY_ACTION_LABELS[row.action] || row.action} · 原计划{" "}
                  {formatCnDate(row.scheduled_date)}
                  {row.note ? ` · ${row.note}` : ""}
                </small>
              </div>
              <span>
                {row.actual_amount != null
                  ? formatMoney(row.actual_amount, row.actual_currency || row.currency)
                  : formatMoney(row.amount, row.currency)}
              </span>
              <time>{new Date(row.created_at).toLocaleString("zh-CN")}</time>
              {!row.undone_at && (
                <button
                  className="icon-button"
                  onClick={() => void onUndo(row)}
                  title="撤销"
                >
                  <Undo2 size={15} />
                </button>
              )}
            </div>
          ))
        ) : (
          <EmptyState text="没有匹配的历史记录" />
        )}
      </div>
    </section>
  );
}
