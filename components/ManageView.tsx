"use client";

import { ChevronDown, ChevronUp, Download, Pencil, Trash2, Upload } from "lucide-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import type {
  AccountRecord,
  CategoryRecord,
  PaymentMethodRecord,
  SortMode,
  SortModes,
} from "@/lib/types";
import {
  CURRENCY_SYMBOLS,
  ICON_MAP,
  ServiceIcon,
  apiFetch,
  sortNamedEntries,
} from "./constants";
import { EmptyState, PageTitle, SelectControl, SortModeControl } from "./ui";

type ManageTab = "accounts" | "payments" | "categories" | "import";

function ManagerLayout({ form, list }: { form: ReactNode; list: ReactNode[] }) {
  return (
    <div className="manager-layout">
      {form}
      <div className="manager-list glass-panel">
        {list.length ? list : <EmptyState text="还没有记录" />}
      </div>
    </div>
  );
}

function ManagerRow({
  title,
  subtitle,
  icon,
  onEdit,
  onDelete,
  onMoveUp,
  onMoveDown,
}: {
  title: string;
  subtitle: string;
  icon?: ReactNode;
  onEdit: () => void;
  onDelete: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}) {
  return (
    <div className="manager-row">
      {icon}
      <div>
        <strong>{title}</strong>
        <small>{subtitle}</small>
      </div>
      {(onMoveUp || onMoveDown) && (
        <span className="sort-actions" aria-label={`调整${title}顺序`}>
          <button
            className="icon-button"
            onClick={onMoveUp}
            disabled={!onMoveUp}
            title="上移"
            aria-label={`上移${title}`}
          >
            <ChevronUp size={14} />
          </button>
          <button
            className="icon-button"
            onClick={onMoveDown}
            disabled={!onMoveDown}
            title="下移"
            aria-label={`下移${title}`}
          >
            <ChevronDown size={14} />
          </button>
        </span>
      )}
      <button className="icon-button" onClick={onEdit} aria-label={`编辑 ${title}`}>
        <Pencil size={15} />
      </button>
      <button
        className="icon-button danger-text"
        onClick={onDelete}
        aria-label={`删除 ${title}`}
      >
        <Trash2 size={15} />
      </button>
    </div>
  );
}

function AccountsManager({
  entries,
  privacy,
  sortMode,
  refresh,
}: {
  entries: AccountRecord[];
  privacy: boolean;
  sortMode: SortMode;
  refresh: () => void;
}) {
  const emptyForm = { id: "", name: "", email: "", region: "", provider: "", notes: "" };
  const [form, setForm] = useState(emptyForm);

  function setField(key: keyof typeof emptyForm, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    await apiFetch(form.id ? `/api/accounts/${form.id}` : "/api/accounts", {
      method: form.id ? "PUT" : "POST",
      body: JSON.stringify(form),
    });
    setForm(emptyForm);
    refresh();
  }

  const sorted = sortNamedEntries(entries, sortMode);

  async function moveRow(index: number, delta: number) {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= sorted.length) return;
    const reordered = [...sorted];
    [reordered[index], reordered[nextIndex]] = [reordered[nextIndex], reordered[index]];
    await apiFetch("/api/accounts/reorder", {
      method: "POST",
      body: JSON.stringify({ orderedIds: reordered.map((row) => row.id) }),
    });
    refresh();
  }

  return (
    <ManagerLayout
      form={
        <form onSubmit={handleSubmit} className="manager-form glass-panel">
          <h3>{form.id ? "编辑账号" : "新增账号"}</h3>
          <label>
            显示名称
            <input
              required
              value={form.name}
              onChange={(event) => setField("name", event.target.value)}
              placeholder="美区 Apple ID"
            />
          </label>
          <label>
            邮箱
            <input
              type={privacy ? "password" : "email"}
              value={form.email}
              onChange={(event) => setField("email", event.target.value)}
              placeholder={privacy ? "隐私模式已隐藏" : undefined}
            />
          </label>
          <div className="two-fields">
            <label>
              地区
              <input
                value={form.region}
                onChange={(event) => setField("region", event.target.value)}
                placeholder="美国"
              />
            </label>
            <label>
              平台
              <input
                value={form.provider}
                onChange={(event) => setField("provider", event.target.value)}
                placeholder="Apple"
              />
            </label>
          </div>
          <label>
            备注
            <textarea
              rows={3}
              value={form.notes}
              onChange={(event) => setField("notes", event.target.value)}
            />
          </label>
          <button className="primary-button">保存账号</button>
        </form>
      }
      list={sorted.map((account, index) => (
        <ManagerRow
          key={account.id}
          title={account.name}
          subtitle={
            [privacy && account.email ? "邮箱已隐藏" : account.email, account.region, account.provider]
              .filter(Boolean)
              .join(" · ") || "未填写详情"
          }
          onEdit={() => setForm(account)}
          onMoveUp={sortMode === "manual" && index > 0 ? () => void moveRow(index, -1) : undefined}
          onMoveDown={
            sortMode === "manual" && index < sorted.length - 1
              ? () => void moveRow(index, 1)
              : undefined
          }
          onDelete={async () => {
            if (confirm(`删除账号“${account.name}”？事项本身不会删除。`)) {
              await apiFetch(`/api/accounts/${account.id}`, { method: "DELETE" });
              refresh();
            }
          }}
        />
      ))}
    />
  );
}

function PaymentMethodsManager({
  entries,
  sortMode,
  refresh,
}: {
  entries: PaymentMethodRecord[];
  sortMode: SortMode;
  refresh: () => void;
}) {
  const emptyForm = {
    id: "",
    name: "",
    type: "card" as PaymentMethodRecord["type"],
    currency: "CNY",
    last_four: "",
    notes: "",
  };
  const [form, setForm] = useState(emptyForm);

  function setField<K extends keyof typeof emptyForm>(key: K, value: (typeof emptyForm)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    await apiFetch(form.id ? `/api/payment-methods/${form.id}` : "/api/payment-methods", {
      method: form.id ? "PUT" : "POST",
      body: JSON.stringify(form),
    });
    setForm(emptyForm);
    refresh();
  }

  const sorted = sortNamedEntries(entries, sortMode);

  async function moveRow(index: number, delta: number) {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= sorted.length) return;
    const reordered = [...sorted];
    [reordered[index], reordered[nextIndex]] = [reordered[nextIndex], reordered[index]];
    await apiFetch("/api/payment-methods/reorder", {
      method: "POST",
      body: JSON.stringify({ orderedIds: reordered.map((row) => row.id) }),
    });
    refresh();
  }

  return (
    <ManagerLayout
      form={
        <form onSubmit={handleSubmit} className="manager-form glass-panel">
          <h3>{form.id ? "编辑支付方式" : "新增支付方式"}</h3>
          <label>
            名称
            <input
              required
              value={form.name}
              onChange={(event) => setField("name", event.target.value)}
              placeholder="美区礼品卡余额"
            />
          </label>
          <div className="two-fields">
            <label>
              类型
              <SelectControl
                value={form.type}
                onChange={(val) => setField("type", val as PaymentMethodRecord["type"])}
                options={[
                  { value: "card", label: "银行卡" },
                  { value: "gift_card", label: "礼品卡" },
                  { value: "balance", label: "账户余额" },
                  { value: "alipay", label: "支付宝" },
                  { value: "wechat", label: "微信" },
                  { value: "paypal", label: "PayPal" },
                  { value: "other", label: "其他" },
                ]}
              />
            </label>
            <label>
              币种
              <SelectControl
                value={form.currency}
                onChange={(val) => setField("currency", val)}
                options={Object.keys(CURRENCY_SYMBOLS).map((code) => ({
                  value: code,
                  label: code,
                }))}
              />
            </label>
          </div>
          <label>
            尾号（可选）
            <input
              maxLength={4}
              value={form.last_four}
              onChange={(event) => setField("last_four", event.target.value)}
            />
          </label>
          <label>
            备注
            <textarea
              rows={3}
              value={form.notes}
              onChange={(event) => setField("notes", event.target.value)}
              placeholder="不要填写完整卡号或验证码"
            />
          </label>
          <button className="primary-button">保存支付方式</button>
        </form>
      }
      list={sorted.map((pm, index) => (
        <ManagerRow
          key={pm.id}
          title={pm.name}
          subtitle={`${pm.type} · ${pm.currency}${pm.last_four ? ` · 尾号 ${pm.last_four}` : ""}`}
          onEdit={() => setForm(pm)}
          onMoveUp={sortMode === "manual" && index > 0 ? () => void moveRow(index, -1) : undefined}
          onMoveDown={
            sortMode === "manual" && index < sorted.length - 1
              ? () => void moveRow(index, 1)
              : undefined
          }
          onDelete={async () => {
            if (confirm(`删除支付方式“${pm.name}”？`)) {
              await apiFetch(`/api/payment-methods/${pm.id}`, { method: "DELETE" });
              refresh();
            }
          }}
        />
      ))}
    />
  );
}

function CategoriesManager({
  entries,
  refresh,
}: {
  entries: CategoryRecord[];
  refresh: () => void;
}) {
  const emptyForm: {
    id: string;
    name: string;
    icon: string;
    color: string;
    sort_order: number | string;
  } = {
    id: "",
    name: "",
    icon: "box",
    color: "#3b82f6",
    sort_order: 0,
  };
  const [form, setForm] = useState(emptyForm);

  function setField<K extends keyof typeof emptyForm>(key: K, value: (typeof emptyForm)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    await apiFetch(form.id ? `/api/categories/${form.id}` : "/api/categories", {
      method: form.id ? "PUT" : "POST",
      body: JSON.stringify(form),
    });
    setForm(emptyForm);
    refresh();
  }

  return (
    <ManagerLayout
      form={
        <form onSubmit={handleSubmit} className="manager-form glass-panel">
          <h3>{form.id ? "编辑分类" : "新增分类"}</h3>
          <label>
            名称
            <input
              required
              value={form.name}
              onChange={(event) => setField("name", event.target.value)}
            />
          </label>
          <div className="two-fields">
            <label>
              图标
              <SelectControl
                value={form.icon}
                onChange={(val) => setField("icon", val)}
                options={Object.keys(ICON_MAP).map((key) => ({ value: key, label: key }))}
              />
            </label>
            <label>
              颜色
              <input
                type="color"
                value={form.color}
                onChange={(event) => setField("color", event.target.value)}
              />
            </label>
          </div>
          <label>
            排序
            <input
              type="number"
              min="0"
              value={form.sort_order}
              onChange={(event) => {
                const raw = event.target.value;
                setField("sort_order", raw === "" ? "" : Number(raw));
              }}
            />
          </label>
          <button className="primary-button">保存分类</button>
        </form>
      }
      list={entries.map((category) => (
        <ManagerRow
          key={category.id}
          title={category.name}
          subtitle={`图标 ${category.icon}`}
          icon={
            <span
              className="service-icon small"
              style={{ color: category.color, background: `${category.color}18` }}
            >
              <ServiceIcon name={category.icon} size={15} />
            </span>
          }
          onEdit={() => setForm({ ...category, sort_order: category.sort_order || 0 })}
          onDelete={async () => {
            if (confirm(`删除分类“${category.name}”？事项会变为未分类。`)) {
              await apiFetch(`/api/categories/${category.id}`, { method: "DELETE" });
              refresh();
            }
          }}
        />
      ))}
    />
  );
}

function CsvImportPanel({ onImport }: { onImport: (file: File) => void }) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  function downloadTemplate() {
    const url = URL.createObjectURL(
      new Blob(
        [
          "\uFEFF",
          "name,type,next_due_date,cycle_mode,window_start_date,amount,currency,cycle_unit,cycle_interval,account_email,service_url,notes\n示例订阅,task,2026-12-31,calendar_month,,0,CNY,month,1,,https://example.com,每个自然月内完成一次",
        ],
        { type: "text/csv" },
      ),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "renewal-hub-import.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="import-panel glass-panel">
      <Upload size={32} />
      <h3>CSV 批量导入</h3>
      <p>
        支持事项名称、类型、日期、金额、币种、周期、账号文本、服务入口和备注。导入前会检查同名同日期记录。
      </p>
      <div>
        <button className="secondary-button" onClick={downloadTemplate}>
          <Download size={15} />
          下载模板
        </button>
        <button className="primary-button" onClick={() => fileInputRef.current?.click()}>
          <Upload size={15} />
          选择 CSV
        </button>
        <input
          ref={fileInputRef}
          hidden
          type="file"
          accept=".csv,text/csv"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onImport(file);
          }}
        />
      </div>
    </div>
  );
}

export function ManageView({
  categories,
  accounts,
  payments,
  privacy,
  sortModes,
  onSortModeChange,
  refresh,
  importItems,
}: {
  categories: CategoryRecord[];
  accounts: AccountRecord[];
  payments: PaymentMethodRecord[];
  privacy: boolean;
  sortModes: SortModes;
  onSortModeChange: (key: keyof SortModes, mode: SortMode) => void;
  refresh: () => void;
  importItems: (file: File) => void;
}) {
  const [tab, setTab] = useState<ManageTab>("accounts");

  const tabs: Array<[ManageTab, string]> = [
    ["accounts", "账号"],
    ["payments", "支付方式"],
    ["categories", "分类"],
    ["import", "批量导入"],
  ];

  return (
    <section className="page-section">
      <PageTitle title="资料管理" subtitle="集中维护账号、支付方式、分类和批量数据" />
      <div className="subtabs-heading">
        <div>
          <span className="section-eyebrow">资料库</span>
          <strong>先维护常用资料，再创建事项</strong>
        </div>
        {tab === "accounts" || tab === "payments" ? (
          <SortModeControl
            value={sortModes[tab]}
            onChange={(mode) => onSortModeChange(tab, mode)}
            automaticLabel="按名称自动排序"
          />
        ) : (
          <small>这些资料会出现在新增事项的选择框中</small>
        )}
      </div>

      <div className="subtabs" role="tablist" aria-label="资料管理分类">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            className={tab === id ? "active" : ""}
            onClick={() => setTab(id)}
            role="tab"
            aria-selected={tab === id}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "accounts" && (
        <AccountsManager
          entries={accounts}
          privacy={privacy}
          sortMode={sortModes.accounts}
          refresh={refresh}
        />
      )}
      {tab === "payments" && (
        <PaymentMethodsManager
          entries={payments}
          sortMode={sortModes.payments}
          refresh={refresh}
        />
      )}
      {tab === "categories" && <CategoriesManager entries={categories} refresh={refresh} />}
      {tab === "import" && <CsvImportPanel onImport={importItems} />}
    </section>
  );
}
