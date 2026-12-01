"use client";

import {
  Activity,
  BellRing,
  CalendarDays,
  Check,
  CircleDollarSign,
  Eye,
  EyeOff,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Sun,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type DragEvent } from "react";
import type {
  AccountRecord,
  ActiveReminderRow,
  CategoryRecord,
  DashboardStats,
  ExchangeRateRow,
  HistoryRow,
  PaymentMethodRecord,
  SerializedItem,
  SortMode,
  SortModes,
} from "@/lib/types";
import { AuthScreen, type AuthState } from "./AuthScreen";
import { CalendarView } from "./CalendarView";
import {
  APP_VERSION,
  NAV_TABS,
  type NavTab,
  apiFetch,
  formatCnDate,
  localDateOffset,
} from "./constants";
import { HistoryView } from "./HistoryView";
import { ItemCard } from "./ItemCard";
import { CompleteModal, ItemDetailModal, ItemFormModal } from "./ItemModals";
import { ManageView } from "./ManageView";
import { SettingsView } from "./SettingsView";
import { EmptyState, PageTitle, SelectControl, StatCard } from "./ui";

type StatusFilter = "active" | "soon" | "overdue" | "archived" | "completed" | "all";

function parseCsvRows(text: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' && text[i + 1] === '"' && inQuotes) {
      cell += '"';
      i++;
    } else if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      row.push(cell);
      cell = "";
    } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some(Boolean)) rows.push(row);

  const headers = rows.shift()?.map((h) => h.trim().replace(/^\ufeff/, "")) || [];
  return rows.map((values) =>
    Object.fromEntries(headers.map((header, idx) => [header, values[idx]?.trim() || ""])),
  );
}

function formatReminderBannerDiff(scheduledDate: string): string {
  const today = new Date(`${localDateOffset()}T12:00:00`);
  const target = new Date(`${scheduledDate}T12:00:00`);
  const diff = Math.round((target.getTime() - today.getTime()) / 86_400_000);
  if (diff < 0) return `已逾期 ${Math.abs(diff)} 天`;
  if (diff === 0) return "今天截止";
  return `剩余 ${diff} 天`;
}

export function RenewalHub() {
  const [auth, setAuth] = useState<AuthState>({
    loading: true,
    needsSetup: false,
    user: null,
  });
  const [items, setItems] = useState<SerializedItem[]>([]);
  const [stats, setStats] = useState<DashboardStats>({
    dueSoon: 0,
    overdue: 0,
    plannedThisMonth: 0,
    actualThisMonth: 0,
    monthlyNormalized: 0,
    annualForecast: 0,
    active: 0,
  });
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [payments, setPayments] = useState<PaymentMethodRecord[]>([]);
  const [rates, setRates] = useState<ExchangeRateRow[]>([]);
  const [reminders, setReminders] = useState<ActiveReminderRow[]>([]);
  const [sortModes, setSortModes] = useState<SortModes>({
    items: "manual",
    accounts: "manual",
    payments: "manual",
  });
  const [activeTab, setActiveTab] = useState<NavTab>("dashboard");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [theme, setTheme] = useState<string>(() =>
    typeof window !== "undefined" ? localStorage.getItem("renewal-theme") || "light" : "light",
  );
  const [privacy, setPrivacy] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? localStorage.getItem("renewal-privacy") === "true"
      : false,
  );
  const [editingItem, setEditingItem] = useState<"new" | SerializedItem | null>(null);
  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const [completingItem, setCompletingItem] = useState<SerializedItem | null>(null);
  const [toast, setToast] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => setToast(""), 3500);
  }, []);

  const checkAuthStatus = useCallback(async () => {
    try {
      const status = await apiFetch<{
        needsSetup: boolean;
        user: { id: string; username: string } | null;
      }>("/api/auth/status");
      setAuth({ loading: false, ...status });
    } catch {
      setAuth({ loading: false, needsSetup: false, user: null });
    }
  }, []);

  const loadAll = useCallback(async () => {
    setRefreshing(true);
    try {
      const [
        itemsRes,
        categoriesRes,
        accountsRes,
        paymentsRes,
        ratesRes,
        remindersRes,
        sortRes,
      ] = await Promise.all([
        apiFetch<{ items: SerializedItem[]; stats: DashboardStats }>("/api/items"),
        apiFetch<{ categories: CategoryRecord[] }>("/api/categories"),
        apiFetch<{ accounts: AccountRecord[] }>("/api/accounts"),
        apiFetch<{ paymentMethods: PaymentMethodRecord[] }>("/api/payment-methods"),
        apiFetch<{ rates: ExchangeRateRow[] }>("/api/rates"),
        apiFetch<{ reminders: ActiveReminderRow[] }>("/api/reminders"),
        apiFetch<{ sortModes: SortModes }>("/api/settings/sort"),
      ]);
      setItems(itemsRes.items);
      setStats(itemsRes.stats);
      setCategories(categoriesRes.categories);
      setAccounts(accountsRes.accounts);
      setPayments(paymentsRes.paymentMethods);
      setRates(ratesRes.rates);
      setReminders(remindersRes.reminders);
      setSortModes(sortRes.sortModes);
    } catch (err) {
      notify(err instanceof Error ? err.message : "加载失败");
    } finally {
      setRefreshing(false);
    }
  }, [notify]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    queueMicrotask(() => {
      void checkAuthStatus();
    });
  }, [checkAuthStatus, theme]);

  useEffect(() => {
    if (auth.user) {
      queueMicrotask(() => {
        void loadAll();
      });
    }
  }, [auth.user, loadAll]);

  const sortedItems = useMemo(() => {
    const mode = sortModes.items;
    return [...items].sort((a, b) =>
      mode === "automatic"
        ? a.remainingDays - b.remainingDays ||
          a.next_due_date.localeCompare(b.next_due_date) ||
          a.name.localeCompare(b.name, "zh-CN")
        : (a.sort_order || 0) - (b.sort_order || 0) ||
          a.next_due_date.localeCompare(b.next_due_date) ||
          a.name.localeCompare(b.name, "zh-CN"),
    );
  }, [items, sortModes.items]);

  const filteredItems = useMemo(
    () =>
      sortedItems.filter((item) => {
        const matchesQuery = `${item.name} ${item.tags.join(" ")} ${item.account?.name || ""}`
          .toLowerCase()
          .includes(searchQuery.toLowerCase());
        const matchesStatus =
          statusFilter === "all" ||
          (statusFilter === "active"
            ? item.status === "active"
            : statusFilter === "overdue"
              ? item.status === "active" && item.remainingDays < 0
              : statusFilter === "soon"
                ? item.status === "active" &&
                  item.remainingDays >= 0 &&
                  item.remainingDays <= 7
                : item.status === statusFilter);
        return matchesQuery && matchesStatus;
      }),
    [sortedItems, searchQuery, statusFilter],
  );

  async function changeSortMode(key: keyof SortModes, mode: SortMode) {
    const next = { ...sortModes, [key]: mode };
    setSortModes(next);
    try {
      await apiFetch("/api/settings/sort", {
        method: "PUT",
        body: JSON.stringify(next),
      });
    } catch (err) {
      setSortModes(sortModes);
      notify(err instanceof Error ? err.message : "排序方式保存失败");
    }
  }

  async function moveItem(itemId: string, delta: number) {
    const index = sortedItems.findIndex((item) => item.id === itemId);
    const nextIndex = index + delta;
    if (index < 0 || nextIndex < 0 || nextIndex >= sortedItems.length) return;
    const reordered = [...sortedItems];
    [reordered[index], reordered[nextIndex]] = [reordered[nextIndex], reordered[index]];
    try {
      await apiFetch("/api/items/reorder", {
        method: "POST",
        body: JSON.stringify({ orderedIds: reordered.map((item) => item.id) }),
      });
      void loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : "事项排序保存失败");
    }
  }

  async function handleDrop(event: DragEvent<HTMLElement>, targetId: string) {
    event.preventDefault();
    const sourceId = draggingId || event.dataTransfer.getData("text/plain");
    setDragOverId(null);
    if (!sourceId || sourceId === targetId || sortModes.items !== "manual") return;
    const fromIndex = sortedItems.findIndex((item) => item.id === sourceId);
    const toIndex = sortedItems.findIndex((item) => item.id === targetId);
    if (fromIndex < 0 || toIndex < 0) return;
    const reordered = [...sortedItems];
    [reordered[fromIndex], reordered[toIndex]] = [reordered[toIndex], reordered[fromIndex]];
    try {
      await apiFetch("/api/items/reorder", {
        method: "POST",
        body: JSON.stringify({ orderedIds: reordered.map((item) => item.id) }),
      });
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : "事项排序保存失败");
    } finally {
      setDraggingId(null);
    }
  }

  async function handleLogout() {
    await apiFetch("/api/auth/logout", { method: "POST", body: "{}" });
    setAuth((prev) => ({ ...prev, user: null }));
  }

  async function handleDismissReminder(id: string) {
    await apiFetch("/api/reminders", {
      method: "POST",
      body: JSON.stringify({ id }),
    });
    void loadAll();
  }

  async function handleUndoHistory(row: HistoryRow) {
    await apiFetch(`/api/items/${row.item_id}/action`, {
      method: "POST",
      body: JSON.stringify({ action: "undo", historyId: row.id }),
    });
    notify("已撤销上次操作");
    void loadAll();
    if (activeTab === "history") setActiveTab("dashboard");
  }

  async function handleCsvImport(file: File) {
    try {
      const parsed = parseCsvRows(await file.text());
      let created = 0;
      let skipped = 0;
      for (const row of parsed) {
        if (
          !row.name ||
          !row.next_due_date ||
          items.some(
            (existing) =>
              existing.name === row.name && existing.next_due_date === row.next_due_date,
          )
        ) {
          skipped++;
          continue;
        }
        await apiFetch("/api/items", {
          method: "POST",
          body: JSON.stringify({
            ...row,
            amount: Number(row.amount) || 0,
            cycle_interval: Number(row.cycle_interval) || 1,
            reminders: [3, 1],
            tags: [],
          }),
        });
        created++;
      }
      notify(`导入完成：新增 ${created} 项，跳过 ${skipped} 项`);
      void loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : "导入失败");
    }
  }

  if (auth.loading) {
    return (
      <main className="loading-screen">
        <RefreshCw className="spin" />
        正在准备续期面板
      </main>
    );
  }

  if (!auth.user) {
    return <AuthScreen state={auth} onDone={() => void checkAuthStatus()} />;
  }

  const filterPills: Array<[StatusFilter, string]> = [
    ["active", "有效"],
    ["soon", "7天内"],
    ["overdue", "逾期"],
    ["archived", "归档"],
    ["completed", "已完成"],
    ["all", "全部"],
  ];

  return (
    <div className="app-shell">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />

      <header className="topbar">
        <div className="brand-block">
          <span className="brand-mark">
            <RefreshCw size={21} strokeWidth={2.4} />
          </span>
          <div>
            <h1>续期面板</h1>
            <span>Renewal Hub {APP_VERSION}</span>
          </div>
        </div>

        <nav className="main-nav" aria-label="主要导航">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                className={activeTab === tab.id ? "active" : ""}
                onClick={() => setActiveTab(tab.id)}
              >
                <Icon size={16} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="header-actions">
          <button
            className="icon-button"
            onClick={() => {
              const next = !privacy;
              setPrivacy(next);
              localStorage.setItem("renewal-privacy", String(next));
            }}
            title={privacy ? "显示隐私信息" : "隐藏金额、账号和邮箱"}
          >
            {privacy ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
          <button
            className="icon-button"
            onClick={() => {
              const next = theme === "dark" ? "light" : "dark";
              setTheme(next);
              document.documentElement.dataset.theme = next;
              localStorage.setItem("renewal-theme", next);
            }}
            title="切换主题"
          >
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button
            className="primary-button compact"
            onClick={() => setEditingItem("new")}
          >
            <Plus size={16} />
            新增事项
          </button>
        </div>
      </header>

      {reminders.length > 0 && (
        <aside className="reminder-strip glass-panel" aria-label="当前提醒">
          <BellRing size={17} />
          <div>
            <strong>{reminders.length} 条待处理提醒</strong>
            <span>
              {reminders
                .slice(0, 3)
                .map(
                  (rem) =>
                    `${rem.name}（${formatCnDate(rem.scheduled_date)} · ${formatReminderBannerDiff(rem.scheduled_date)}）`,
                )
                .join("、")}
            </span>
          </div>
          <button
            className="secondary-button compact"
            onClick={() => void handleDismissReminder(reminders[0].id)}
          >
            处理第一条
          </button>
        </aside>
      )}

      <main>
        {activeTab === "dashboard" && (
          <section className="page-section">
            <header className="dashboard-heading">
              <div>
                <span className="section-kicker">今日概览</span>
                <h2>
                  {stats.overdue > 0
                    ? `${stats.overdue} 项已经逾期`
                    : stats.dueSoon > 0
                      ? `${stats.dueSoon} 项将在 7 天内到期`
                      : "续期安排井然有序"}
                </h2>
                <p>
                  {stats.overdue > 0
                    ? "建议优先处理逾期事项，避免服务中断。"
                    : "集中查看接下来的续费、充值与周期任务。"}
                </p>
              </div>
              <div className="today-chip">
                <CalendarDays size={18} />
                <span>
                  今天
                  <strong>
                    {new Intl.DateTimeFormat("zh-CN", {
                      month: "long",
                      day: "numeric",
                      weekday: "long",
                    }).format(new Date())}
                  </strong>
                </span>
              </div>
            </header>

            <div className="overview glass-panel">
              <StatCard
                label="7 天内"
                value={stats.dueSoon}
                hint="未来一周需要关注"
                icon={<BellRing />}
                tone="amber"
              />
              <StatCard
                label="已逾期"
                value={stats.overdue}
                hint="建议尽快处理"
                icon={<Activity />}
                tone="red"
              />
              <StatCard
                label="本月计划"
                value={privacy ? "••••" : `¥${stats.plannedThisMonth.toLocaleString()}`}
                hint="预计人民币支出"
                icon={<CalendarDays />}
                tone="blue"
              />
              <StatCard
                label="本月实际"
                value={privacy ? "••••" : `¥${stats.actualThisMonth.toLocaleString()}`}
                hint="已记录人民币支出"
                icon={<CircleDollarSign />}
                tone="green"
              />
            </div>

            <div className="cost-summary glass-panel">
              <span>
                <small>月均成本</small>
                <strong>
                  {privacy ? "••••" : `¥${stats.monthlyNormalized.toLocaleString()}`}
                </strong>
              </span>
              <span>
                <small>年度预计</small>
                <strong>
                  {privacy ? "••••" : `¥${stats.annualForecast.toLocaleString()}`}
                </strong>
              </span>
              <span>
                <small>有效事项</small>
                <strong>{stats.active}</strong>
              </span>
            </div>

            <PageTitle
              title="续期清单"
              subtitle={`${stats.active} 个有效事项，集中查看订阅、服务与周期任务`}
              action={
                <span className="refresh-note">
                  {refreshing && <RefreshCw className="spin" size={14} />}
                  实时状态
                </span>
              }
            />

            <div className="filterbar glass-panel">
              <label className="searchbox">
                <Search size={16} />
                <input
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="搜索事项、标签或账号"
                />
              </label>
              <div className="filter-pills">
                {filterPills.map(([key, label]) => (
                  <button
                    key={key}
                    className={statusFilter === key ? "active" : ""}
                    onClick={() => setStatusFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="sort-control-wrap">
                <SelectControl
                  value={sortModes.items}
                  ariaLabel="清单排序方式"
                  onChange={(val) => void changeSortMode("items", val as SortMode)}
                  options={[
                    { value: "manual", label: "手动排序" },
                    { value: "automatic", label: "自动排序" },
                  ]}
                />
              </div>
            </div>

            <div className="item-grid">
              {filteredItems.map((item) => {
                const index = sortedItems.findIndex((x) => x.id === item.id);
                const manualMode = sortModes.items === "manual";
                return (
                  <ItemCard
                    key={item.id}
                    item={item}
                    privacy={privacy}
                    onOpen={() => setDetailItemId(item.id)}
                    onComplete={() => setCompletingItem(item)}
                    onMoveUp={
                      manualMode && index > 0
                        ? () => void moveItem(item.id, -1)
                        : undefined
                    }
                    onMoveDown={
                      manualMode && index < sortedItems.length - 1
                        ? () => void moveItem(item.id, 1)
                        : undefined
                    }
                    onDragStart={
                      manualMode
                        ? (event) => {
                            event.dataTransfer.effectAllowed = "move";
                            event.dataTransfer.setData("text/plain", item.id);
                            setDraggingId(item.id);
                            setDragOverId(null);
                          }
                        : undefined
                    }
                    onDragOver={
                      manualMode
                        ? (event) => {
                            if (draggingId && draggingId !== item.id) {
                              event.preventDefault();
                              event.dataTransfer.dropEffect = "move";
                              setDragOverId(item.id);
                            }
                          }
                        : undefined
                    }
                    onDrop={
                      manualMode
                        ? (event) => void handleDrop(event, item.id)
                        : undefined
                    }
                    onDragEnd={() => {
                      setDraggingId(null);
                      setDragOverId(null);
                    }}
                    isDragging={draggingId === item.id}
                    isDragOver={dragOverId === item.id}
                  />
                );
              })}
              {!filteredItems.length && <EmptyState text="没有符合条件的事项" />}
            </div>
          </section>
        )}

        {activeTab === "calendar" && (
          <CalendarView items={items} privacy={privacy} onOpen={setDetailItemId} />
        )}
        {activeTab === "history" && <HistoryView onUndo={handleUndoHistory} />}
        {activeTab === "manage" && (
          <ManageView
            categories={categories}
            accounts={accounts}
            payments={payments}
            privacy={privacy}
            sortModes={sortModes}
            onSortModeChange={(key, mode) => void changeSortMode(key, mode)}
            refresh={() => void loadAll()}
            importItems={(file) => void handleCsvImport(file)}
          />
        )}
        {activeTab === "settings" && (
          <SettingsView
            rates={rates}
            onLogout={() => void handleLogout()}
            notify={notify}
          />
        )}
      </main>

      {editingItem && (
        <ItemFormModal
          item={editingItem === "new" ? undefined : editingItem}
          items={items}
          categories={categories}
          accounts={accounts}
          payments={payments}
          onClose={() => setEditingItem(null)}
          onDone={() => {
            const wasNew = editingItem === "new";
            setEditingItem(null);
            void loadAll();
            notify(wasNew ? "事项已创建" : "事项已更新");
          }}
        />
      )}

      {detailItemId && (
        <ItemDetailModal
          itemId={detailItemId}
          privacy={privacy}
          onClose={() => setDetailItemId(null)}
          onEdit={(item) => {
            setDetailItemId(null);
            setEditingItem(item);
          }}
          onComplete={(item) => {
            setDetailItemId(null);
            setCompletingItem(item);
          }}
          onChanged={() => void loadAll()}
        />
      )}

      {completingItem && (
        <CompleteModal
          item={completingItem}
          onClose={() => setCompletingItem(null)}
          onDone={() => {
            setCompletingItem(null);
            void loadAll();
            notify("已记录本次完成，可在历史中撤销");
          }}
        />
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <Check size={15} />
          {toast}
        </div>
      )}
    </div>
  );
}
