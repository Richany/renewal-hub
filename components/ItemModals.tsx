"use client";

import {
  Activity,
  Archive,
  BellRing,
  Check,
  ChevronDown,
  ExternalLink,
  History,
  Pencil,
  RefreshCw,
  Settings,
  Trash2,
  Undo2,
  Zap,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type {
  AccountRecord,
  CategoryRecord,
  HistoryRow,
  ItemType,
  PaymentMethodRecord,
  SerializedItem,
} from "@/lib/types";
import {
  CURRENCY_SYMBOLS,
  HISTORY_ACTION_LABELS,
  TYPE_DESCRIPTIONS,
  TYPE_LABELS,
  apiFetch,
  formatCnDate,
  formatMoney,
  formatRemainingDays,
  formatWindowRange,
  localDateOffset,
  windowLabel,
  windowRuleHint,
} from "./constants";
import { DateField, InfoCell, Modal, SelectControl } from "./ui";

function generateRequestId(): string {
  const cryptoObj = globalThis.crypto;
  if (typeof cryptoObj?.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  if (typeof cryptoObj?.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

export function CompleteModal({
  item,
  onClose,
  onDone,
}: {
  item: SerializedItem;
  onClose: () => void;
  onDone: () => void;
}) {
  const [actualAmount, setActualAmount] = useState(String(item.amount || 0));
  const [actualCurrency, setActualCurrency] = useState(item.currency);
  const [note, setNote] = useState("");
  const [newDueDate, setNewDueDate] = useState(
    item.cycle_unit === "none" ? "" : item.next_due_date,
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await apiFetch(`/api/items/${item.id}/action`, {
        method: "POST",
        body: JSON.stringify({
          action: "completed",
          actualAmount: Number(actualAmount),
          actualCurrency,
          newDueDate: (item.cycle_unit === "none" && newDueDate) || null,
          note,
          requestId: generateRequestId(),
        }),
      });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失败");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title={item.type === "task" ? "确认已完成" : "确认已续费"}
      subtitle={`原计划 ${formatCnDate(item.next_due_date)}`}
      onClose={onClose}
    >
      <form className="modal-body modal-form stack-form" onSubmit={handleSubmit}>
        <div className="form-grid">
          <label>
            本次实付金额
            <input
              type="number"
              min="0"
              step="0.01"
              value={actualAmount}
              onChange={(event) => setActualAmount(event.target.value)}
            />
          </label>
          <label>
            实付币种
            <SelectControl
              value={actualCurrency}
              onChange={setActualCurrency}
              options={Object.keys(CURRENCY_SYMBOLS).map((code) => ({
                value: code,
                label: code,
              }))}
            />
          </label>
          {item.cycle_unit === "none" && (
            <label className="span-2">
              新的到期日期（留空则结束此事项）
              <DateField
                value={newDueDate}
                onChange={setNewDueDate}
                ariaLabel="新的到期日期"
              />
            </label>
          )}
          <label className="span-2">
            本次备注
            <textarea
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="例如：使用礼品卡续费，实际到账 30 天"
            />
          </label>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose}>
            取消
          </button>
          <button className="primary-button" disabled={submitting}>
            <Check size={16} />
            确认并记录
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface ItemFormState {
  name: string;
  type: ItemType;
  category_id: string;
  parent_id: string;
  required_for_parent: boolean;
  amount: string;
  currency: string;
  include_in_stats: boolean;
  custom_rate: string | number;
  custom_cny_amount: string | number;
  account_email: string;
  account_id: string;
  payment_method_id: string;
  service_url: string;
  privacy_mode: boolean;
  notes: string;
  tags: string;
  icon: string;
  color: string;
  next_due_date: string;
  cycle_unit: "none" | "day" | "week" | "month" | "year";
  cycle_interval: number | string;
  cycle_mode: "fixed" | "calendar_month" | "rolling_window" | "before_expiry";
  window_start_date: string | null;
  window_days: number | string;
  reminders: string;
}

export function ItemFormModal({
  item,
  items,
  categories,
  accounts,
  payments,
  onClose,
  onDone,
}: {
  item?: SerializedItem;
  items: SerializedItem[];
  categories: CategoryRecord[];
  accounts: AccountRecord[];
  payments: PaymentMethodRecord[];
  onClose: () => void;
  onDone: () => void;
}) {
  const initialState: ItemFormState = item
    ? {
        name: item.name,
        type: item.type,
        category_id: item.category_id || "",
        parent_id: item.parent_id || "",
        required_for_parent: item.required_for_parent,
        amount: String(item.amount),
        currency: item.currency,
        include_in_stats: item.include_in_stats,
        custom_rate: item.custom_rate ?? "",
        custom_cny_amount: item.custom_cny_amount ?? "",
        account_email: item.account_email,
        account_id: item.account_id || "",
        payment_method_id: item.payment_method_id || "",
        service_url: item.service_url,
        privacy_mode: item.privacy_mode,
        notes: item.notes,
        tags: item.tags.join("，"),
        icon: item.icon,
        color: item.color,
        next_due_date: item.next_due_date,
        cycle_unit: item.cycle_unit,
        cycle_interval: item.cycle_interval,
        cycle_mode: item.window_days > 0 ? "before_expiry" : item.cycle_mode,
        window_start_date: item.window_start_date,
        window_days: item.window_days || 180,
        reminders: item.reminders.join("，"),
      }
    : {
        name: "",
        type: "manual",
        category_id: categories[0]?.id || "",
        parent_id: "",
        required_for_parent: true,
        amount: "",
        currency: "CNY",
        include_in_stats: true,
        custom_rate: "",
        custom_cny_amount: "",
        account_email: "",
        account_id: "",
        payment_method_id: "",
        service_url: "",
        privacy_mode: false,
        notes: "",
        tags: "",
        icon: "sparkles",
        color: "#3b82f6",
        next_due_date: localDateOffset(7),
        cycle_unit: "month",
        cycle_interval: 1,
        cycle_mode: "fixed",
        window_start_date: localDateOffset(7),
        window_days: 180,
        reminders: "3，1",
      };

  const [form, setForm] = useState<ItemFormState>(initialState);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  function updateField<K extends keyof ItemFormState>(key: K, value: ItemFormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const payload = {
        ...form,
        amount: Number(form.amount) || 0,
        cycle_interval: Number(form.cycle_interval) || 1,
        cycle_mode: form.cycle_mode,
        window_days: form.cycle_mode === "before_expiry" ? Number(form.window_days) || 180 : 0,
        window_start_date:
          form.cycle_mode === "rolling_window"
            ? form.window_start_date || form.next_due_date
            : null,
        reminders: String(form.reminders)
          .split(/[,，\s]+/)
          .map(Number)
          .filter(Number.isFinite),
        tags: String(form.tags)
          .split(/[,，]/)
          .map((s) => s.trim())
          .filter(Boolean),
        custom_rate: form.custom_rate === "" ? null : Number(form.custom_rate),
        custom_cny_amount:
          form.custom_cny_amount === "" ? null : Number(form.custom_cny_amount),
      };

      await apiFetch(item ? `/api/items/${item.id}` : "/api/items", {
        method: item ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSubmitting(false);
    }
  }

  const quickCycleValue =
    form.cycle_mode === "calendar_month"
      ? "month"
      : form.cycle_unit === "month" && Number(form.cycle_interval) === 6
        ? "half_year"
        : ["month", "year", "none"].includes(form.cycle_unit)
          ? form.cycle_unit
          : "advanced";

  const dateFieldLabel =
    form.cycle_mode === "calendar_month"
      ? "所在月份"
      : form.cycle_mode === "before_expiry"
        ? "当前到期日"
        : form.cycle_mode === "rolling_window"
          ? "周期开始日"
          : "下次日期";

  const cycleModeHelp =
    form.cycle_mode === "calendar_month"
      ? "填写所在月份；本月任意一天完成，完成后自动进入下个月。"
      : form.cycle_mode === "before_expiry"
        ? "填写当前有效期到期日；从到期前指定天数起即可完成，完成后自动顺延一个周期。"
        : form.cycle_mode === "rolling_window"
          ? "填写窗口开始日；本期截止日按周期计算，完成后下一窗口从截止日次日开始。"
          : "按指定日期提醒和推进下一期。";

  return (
    <Modal
      title={item ? "编辑事项" : "新增事项"}
      subtitle="日期、金额、关联关系和提醒都可以随时调整"
      onClose={onClose}
      wide
    >
      <form className="modal-body modal-form" onSubmit={handleSubmit}>
        <section className="form-section">
          <div className="form-section-heading">
            <div>
              <span className="section-eyebrow">事项信息</span>
              <h3>设置事项基础信息</h3>
              <p>名称、类型和计划日期将用于生成首页提醒。</p>
            </div>
            <span className="section-badge">基础信息</span>
          </div>
          <div className="form-grid">
            <label className="span-2">
              事项名称
              <input
                value={form.name}
                onChange={(event) => updateField("name", event.target.value)}
                required
                autoFocus
                placeholder="例如：iCloud+"
              />
            </label>
            <label className="span-2">
              事项类型
              <span className="type-picker" role="radiogroup" aria-label="事项类型">
                {(Object.entries(TYPE_LABELS) as Array<[ItemType, string]>).map(
                  ([typeKey, typeLabel]) => (
                    <button
                      key={typeKey}
                      type="button"
                      className={`type-option ${form.type === typeKey ? "active" : ""}`}
                      onClick={() => updateField("type", typeKey)}
                      role="radio"
                      aria-checked={form.type === typeKey}
                    >
                      <strong>{typeLabel}</strong>
                      <small>{TYPE_DESCRIPTIONS[typeKey]}</small>
                    </button>
                  ),
                )}
              </span>
            </label>
            <label>
              分类
              <SelectControl
                value={form.category_id || ""}
                onChange={(val) => {
                  const category = categories.find((c) => c.id === val);
                  setForm((prev) => ({
                    ...prev,
                    category_id: val,
                    icon: category?.icon || prev.icon,
                    color: category?.color || prev.color,
                  }));
                }}
                options={[
                  { value: "", label: "未分类" },
                  ...categories.map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
            </label>
            <label>
              {dateFieldLabel}
              <DateField
                value={
                  form.cycle_mode === "rolling_window" && form.window_start_date
                    ? form.window_start_date
                    : form.next_due_date
                }
                onChange={(val) =>
                  form.cycle_mode === "rolling_window"
                    ? updateField("window_start_date", val)
                    : updateField("next_due_date", val)
                }
                ariaLabel={
                  form.cycle_mode === "before_expiry"
                    ? "当前到期日"
                    : form.cycle_mode === "rolling_window"
                      ? "周期开始日"
                      : "下次日期"
                }
                required
              />
            </label>
            <label>
              领取窗口规则
              <SelectControl
                value={form.cycle_mode}
                onChange={(val) => {
                  const nextMode = val as ItemFormState["cycle_mode"];
                  setForm((prev) => ({
                    ...prev,
                    cycle_mode: nextMode,
                    cycle_unit:
                      nextMode === "calendar_month"
                        ? "month"
                        : nextMode === "before_expiry" && prev.cycle_unit === "none"
                          ? "year"
                          : prev.cycle_unit,
                    cycle_interval: nextMode === "calendar_month" ? 1 : prev.cycle_interval,
                    window_days:
                      nextMode === "before_expiry" ? prev.window_days || 180 : prev.window_days,
                    window_start_date:
                      nextMode === "rolling_window"
                        ? prev.window_start_date || prev.next_due_date
                        : nextMode === "calendar_month"
                          ? prev.next_due_date
                          : null,
                  }));
                }}
                options={[
                  { value: "fixed", label: "固定日期周期" },
                  { value: "calendar_month", label: "自然月内任意一天完成一次" },
                  { value: "rolling_window", label: "滚动窗口（开始日—截止日）" },
                  { value: "before_expiry", label: "到期前窗口内任意一天完成" },
                ]}
              />
              <small className="field-help">{cycleModeHelp}</small>
            </label>
            {form.cycle_mode === "before_expiry" && (
              <label>
                到期前开放天数
                <input
                  type="number"
                  min="1"
                  max="3650"
                  value={form.window_days}
                  onChange={(event) => {
                    const raw = event.target.value;
                    updateField("window_days", raw === "" ? "" : Number(raw));
                  }}
                />
                <small className="field-help">
                  例如 180 天：到期前 180 天起，任意一天完成续期即可。
                </small>
              </label>
            )}
            <label>
              常用周期
              <SelectControl
                value={quickCycleValue}
                onChange={(val) => {
                  if (val === "advanced") {
                    setShowAdvanced(true);
                  } else if (val === "half_year") {
                    updateField("cycle_unit", "month");
                    updateField("cycle_interval", 6);
                  } else {
                    updateField("cycle_unit", val as ItemFormState["cycle_unit"]);
                    updateField("cycle_interval", 1);
                  }
                }}
                options={[
                  { value: "month", label: "每个自然月" },
                  { value: "half_year", label: "每六个月（短信保号等）" },
                  { value: "year", label: "每个自然年" },
                  { value: "none", label: "不自动重复" },
                  { value: "advanced", label: "固定天数 / 周数" },
                ]}
              />
              <small className="field-help">常用周期会自动填入高级规则。</small>
            </label>
            <label>
              币种
              <SelectControl
                value={form.currency}
                onChange={(val) => updateField("currency", val)}
                options={Object.keys(CURRENCY_SYMBOLS).map((code) => ({
                  value: code,
                  label: `${code} · ${CURRENCY_SYMBOLS[code]}`,
                }))}
              />
            </label>
            <label>
              金额
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.amount}
                onChange={(event) => updateField("amount", event.target.value)}
              />
            </label>
            <label>
              账号
              <SelectControl
                value={form.account_id || ""}
                onChange={(val) => updateField("account_id", val)}
                options={[
                  { value: "", label: "不关联账号" },
                  ...accounts.map((acc) => ({
                    value: acc.id,
                    label: `${acc.name}${acc.region ? ` · ${acc.region}` : ""}`,
                  })),
                ]}
              />
            </label>
            <label>
              支付方式
              <SelectControl
                value={form.payment_method_id || ""}
                onChange={(val) => updateField("payment_method_id", val)}
                options={[
                  { value: "", label: "不关联支付方式" },
                  ...payments.map((pm) => ({ value: pm.id, label: pm.name })),
                ]}
              />
            </label>
            <label className="span-2">
              服务/续费入口
              <input
                type="url"
                value={form.service_url || ""}
                onChange={(event) => updateField("service_url", event.target.value)}
                placeholder="https://..."
              />
            </label>
            <label className="span-2">
              标签
              <input
                value={form.tags}
                onChange={(event) => updateField("tags", event.target.value)}
                placeholder="Apple，美区，生产环境"
              />
            </label>
            <label className="span-2">
              备注
              <textarea
                rows={3}
                value={form.notes}
                onChange={(event) => updateField("notes", event.target.value)}
                placeholder="不要填写密码或完整银行卡号"
              />
            </label>
          </div>
        </section>

        <button
          type="button"
          className="advanced-toggle"
          onClick={() => setShowAdvanced(!showAdvanced)}
          aria-expanded={showAdvanced}
        >
          <span className="advanced-toggle-icon">
            <Settings size={15} />
          </span>
          <span className="advanced-toggle-copy">
            <strong>高级选项</strong>
            <small>周期细节、提醒、统计、隐私和前置任务</small>
          </span>
          <ChevronDown size={15} className={showAdvanced ? "rotate" : ""} />
        </button>

        {showAdvanced && (
          <div className="advanced-panel form-grid">
            <div className="advanced-panel-heading span-2">
              <div>
                <span className="section-eyebrow">按需配置</span>
                <strong>让规则更贴合你的实际流程</strong>
              </div>
              <small>不确定时可以保持默认值</small>
            </div>
            <label>
              精确周期单位
              <SelectControl
                value={form.cycle_unit}
                onChange={(val) => updateField("cycle_unit", val as ItemFormState["cycle_unit"])}
                disabled={form.cycle_mode === "calendar_month"}
                options={[
                  { value: "day", label: "固定天数" },
                  { value: "week", label: "固定周数" },
                  { value: "month", label: "自然月" },
                  { value: "year", label: "自然年" },
                  { value: "none", label: "不重复" },
                ]}
              />
              <small className="field-help">与周期数量一起计算下一期。</small>
            </label>
            <label>
              周期数量
              <input
                type="number"
                min="1"
                value={form.cycle_interval}
                onChange={(event) => {
                  const raw = event.target.value;
                  updateField("cycle_interval", raw === "" ? "" : Number(raw));
                }}
              />
              <small className="field-help">固定 30 天：单位选“固定天数”，数量填 30。</small>
            </label>
            <label className="span-2">
              关联到自动订阅
              <SelectControl
                value={form.parent_id || ""}
                onChange={(val) => {
                  updateField("parent_id", val);
                  if (val) updateField("type", "task");
                }}
                options={[
                  { value: "", label: "不关联" },
                  ...items
                    .filter((other) => other.type === "auto" && other.id !== item?.id)
                    .map((other) => ({ value: other.id, label: other.name })),
                ]}
              />
            </label>
            {form.parent_id && (
              <label className="check-label span-2">
                <input
                  type="checkbox"
                  checked={!!form.required_for_parent}
                  onChange={(event) =>
                    updateField("required_for_parent", event.target.checked)
                  }
                />
                <span>
                  <strong>必须完成的前置任务</strong>
                  <small>未完成时主订阅不会默认跨期。</small>
                </span>
              </label>
            )}
            <label>
              固定汇率
              <input
                type="number"
                min="0"
                step="0.0001"
                value={form.custom_rate}
                onChange={(event) => updateField("custom_rate", event.target.value)}
              />
            </label>
            <label>
              固定人民币金额
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.custom_cny_amount}
                onChange={(event) => updateField("custom_cny_amount", event.target.value)}
              />
            </label>
            <label className="span-2">
              提醒节点
              <input
                value={form.reminders}
                onChange={(event) => updateField("reminders", event.target.value)}
                placeholder="180，30，7，3，1"
              />
              <small>每个节点会生成独立网页提醒，不再把 180 天当成连续警告。</small>
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={!!form.include_in_stats}
                onChange={(event) => updateField("include_in_stats", event.target.checked)}
              />
              <span>
                <strong>计入支出统计</strong>
                <small>充值任务建议关闭，避免重复计算。</small>
              </span>
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={!!form.privacy_mode}
                onChange={(event) => updateField("privacy_mode", event.target.checked)}
              />
              <span>
                <strong>单项隐私模式</strong>
                <small>首页隐藏账号和金额。</small>
              </span>
            </label>
            <label className="span-2">
              兼容账号文本
              <input
                value={form.account_email || ""}
                onChange={(event) => updateField("account_email", event.target.value)}
                placeholder="尚未建立账号档案时可临时填写"
              />
            </label>
          </div>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose}>
            取消
          </button>
          <button className="primary-button" disabled={submitting}>
            {submitting && <RefreshCw className="spin" size={16} />}
            {item ? "保存修改" : "创建事项"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface ItemDetailPayload {
  item: SerializedItem;
  history: HistoryRow[];
  children: SerializedItem[];
}

export function ItemDetailModal({
  itemId,
  privacy,
  onClose,
  onEdit,
  onComplete,
  onChanged,
}: {
  itemId: string;
  privacy: boolean;
  onClose: () => void;
  onEdit: (item: SerializedItem) => void;
  onComplete: (item: SerializedItem) => void;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<ItemDetailPayload | null>(null);
  const [error, setError] = useState("");

  async function runAction(action: string, extra: Record<string, unknown> = {}) {
    try {
      await apiFetch(`/api/items/${itemId}/action`, {
        method: "POST",
        body: JSON.stringify({ action, ...extra }),
      });
      onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失败");
    }
  }

  useEffect(() => {
    apiFetch<ItemDetailPayload>(`/api/items/${itemId}`)
      .then(setDetail)
      .catch((err) => setError(err instanceof Error ? err.message : "加载失败"));
  }, [itemId]);

  return (
    <Modal
      title={detail?.item.name || "事项详情"}
      subtitle={
        detail?.item.category?.name || (detail ? TYPE_LABELS[detail.item.type] : "正在加载")
      }
      onClose={onClose}
      wide
    >
      <div className="modal-body">
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {detail ? (
          <>
            <div className={`detail-hero ${detail.item.remainingDays < 0 ? "danger" : ""}`}>
              <span>{windowLabel(detail.item)}</span>
              <strong>{formatWindowRange(detail.item)}</strong>
              <small>
                {windowRuleHint(detail.item)} ·{" "}
                {privacy || detail.item.privacy_mode
                  ? "金额已隐藏"
                  : `${formatMoney(detail.item.amount, detail.item.currency)} · 约 ¥${detail.item.cny_amount.toLocaleString()}`}
              </small>
            </div>
            <div className="detail-grid">
              <InfoCell
                label="关联账号"
                value={
                  privacy
                    ? "••••••"
                    : detail.item.account?.name || detail.item.account_email || "未填写"
                }
              />
              <InfoCell
                label="账号邮箱"
                value={
                  privacy
                    ? "••••••"
                    : detail.item.account?.email || detail.item.account_email || "未填写"
                }
              />
              <InfoCell
                label="支付方式"
                value={detail.item.payment_method?.name || "未填写"}
              />
              <InfoCell label="事项类型" value={TYPE_LABELS[detail.item.type]} />
              <InfoCell
                label="提醒节点"
                value={detail.item.reminders.map((d) => `${d}天`).join("、")}
              />
              <InfoCell
                label="月均成本"
                value={
                  privacy
                    ? "••••••"
                    : `¥${detail.item.normalized_monthly_cny.toLocaleString()}`
                }
              />
            </div>

            {detail.item.service_url && (
              <a
                className="service-link"
                href={detail.item.service_url}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={15} />
                打开续费或领取页面
              </a>
            )}

            {detail.item.notes && (
              <div className="notes-box">
                <strong>备注</strong>
                <p>{detail.item.notes}</p>
              </div>
            )}

            {detail.children.length > 0 && (
              <section className="detail-section">
                <h3>
                  <Zap size={15} />
                  本期前置任务 {detail.item.completed_required_child_count}/
                  {detail.item.required_child_count}
                </h3>
                {detail.children.map((child) => (
                  <div key={child.id} className="linked-row">
                    <span
                      className={`status-dot ${child.remainingDays < 0 ? "red" : "green"}`}
                    />
                    <div>
                      <strong>{child.name}</strong>
                      <small>
                        {formatCnDate(child.next_due_date)} ·{" "}
                        {child.required_for_parent ? "必须完成" : "仅提醒"}
                      </small>
                    </div>
                    <em>{formatRemainingDays(child.remainingDays)}</em>
                  </div>
                ))}
              </section>
            )}

            <section className="detail-section">
              <h3>
                <History size={15} />
                最近记录
              </h3>
              {detail.history.length ? (
                detail.history.slice(0, 8).map((row) => (
                  <div
                    key={row.id}
                    className={`history-row ${row.undone_at ? "is-undone" : ""}`}
                  >
                    <span className="history-mark">
                      <Check size={13} />
                    </span>
                    <div>
                      <strong>
                        {HISTORY_ACTION_LABELS[row.action] || row.action}
                        {row.undone_at ? "（已撤销）" : ""}
                      </strong>
                      <small>
                        原计划 {formatCnDate(row.scheduled_date)}
                        {row.note ? ` · ${row.note}` : ""}
                      </small>
                    </div>
                    <time>{new Date(row.created_at).toLocaleDateString("zh-CN")}</time>
                  </div>
                ))
              ) : (
                <p className="empty-copy">还没有历史记录</p>
              )}
            </section>

            <div className="detail-action-heading">
              <div>
                <span className="section-eyebrow">下一步</span>
                <strong>你想怎么处理这项事项？</strong>
              </div>
              <small>变更会立即同步到首页和日历</small>
            </div>

            <div className="detail-actions">
              <button
                className="secondary-button"
                onClick={() => onEdit(detail.item)}
              >
                <Pencil size={15} />
                编辑
              </button>
              <button
                className="secondary-button"
                onClick={() =>
                  runAction(detail.item.status === "paused" ? "resume" : "pause")
                }
              >
                <Activity size={15} />
                {detail.item.status === "paused" ? "恢复" : "暂停"}
              </button>
              <button
                className="secondary-button"
                onClick={() => runAction("snooze", { snoozeDays: 1 })}
              >
                <BellRing size={15} />
                明天提醒
              </button>
              <button
                className="secondary-button"
                onClick={() => runAction("archive")}
              >
                <Archive size={15} />
                归档
              </button>
              <button
                className="secondary-button danger-text"
                onClick={() => {
                  if (
                    confirm(
                      `将“${detail.item.name}”移入回收站？之后仍可从回收站恢复。`,
                    )
                  ) {
                    void runAction("trash");
                  }
                }}
              >
                <Trash2 size={15} />
                移入回收站
              </button>
              {detail.history.some((row) => !row.undone_at) && (
                <button
                  className="secondary-button"
                  onClick={() => runAction("undo")}
                >
                  <Undo2 size={15} />
                  撤销上次
                </button>
              )}
              {detail.item.type !== "auto" && detail.item.status === "active" && (
                <button
                  className="primary-button"
                  disabled={!detail.item.cycle_available}
                  onClick={() => onComplete(detail.item)}
                >
                  <Check size={15} />
                  {detail.item.cycle_available
                    ? detail.item.type === "manual"
                      ? "确认已续费"
                      : "确认已完成"
                    : "等待周期开始"}
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="loading-block">
            <RefreshCw className="spin" />
            正在读取
          </div>
        )}
      </div>
    </Modal>
  );
}
