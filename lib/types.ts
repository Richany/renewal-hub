export type ItemType = "auto" | "manual" | "task" | "one_time";
export type CycleUnit = "none" | "day" | "week" | "month" | "year";
export type CycleMode = "fixed" | "calendar_month" | "rolling_window";
export type ItemStatus = "active" | "paused" | "archived" | "completed" | "trash";
export type UrgencyStatus = "overdue" | "today" | "soon" | "normal" | "snoozed";
export type SortMode = "manual" | "automatic";

export interface CategoryRecord {
  id: string;
  name: string;
  icon: string;
  color: string;
  sort_order: number;
  created_at: string;
}

export interface AccountRecord {
  id: string;
  name: string;
  email: string;
  region: string;
  provider: string;
  notes: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface PaymentMethodRecord {
  id: string;
  name: string;
  type: "card" | "gift_card" | "balance" | "alipay" | "wechat" | "paypal" | "other";
  currency: string;
  last_four: string;
  notes: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface ItemRow {
  id: string;
  name: string;
  type: ItemType;
  category_id: string | null;
  parent_id: string | null;
  required_for_parent: number;
  amount: number;
  currency: string;
  include_in_stats: number;
  custom_rate: number | null;
  custom_cny_amount: number | null;
  account_email: string;
  account_id: string | null;
  payment_method_id: string | null;
  service_url: string;
  privacy_mode: number;
  notes: string;
  tags: string;
  icon: string;
  color: string;
  next_due_date: string;
  cycle_unit: CycleUnit;
  cycle_interval: number;
  anchor_day: number | null;
  cycle_mode: CycleMode;
  window_start_date: string | null;
  window_days: number;
  sort_order: number;
  reminders: string;
  status: ItemStatus;
  snoozed_until: string | null;
  created_at: string;
  updated_at: string;
}

export interface SerializedItem {
  id: string;
  name: string;
  type: ItemType;
  category_id: string | null;
  parent_id: string | null;
  required_for_parent: boolean;
  amount: number;
  currency: string;
  include_in_stats: boolean;
  custom_rate: number | null;
  custom_cny_amount: number | null;
  account_email: string;
  account_id: string | null;
  payment_method_id: string | null;
  service_url: string;
  privacy_mode: boolean;
  notes: string;
  tags: string[];
  icon: string;
  color: string;
  next_due_date: string;
  cycle_unit: CycleUnit;
  cycle_interval: number;
  anchor_day: number | null;
  cycle_mode: CycleMode;
  window_start_date: string | null;
  window_days: number;
  sort_order: number;
  reminders: number[];
  status: ItemStatus;
  snoozed_until: string | null;
  created_at: string;
  updated_at: string;
  category: { name: string; icon: string; color: string } | null;
  account: { id: string; name: string; email: string; region: string; provider: string } | null;
  payment_method: { id: string; name: string; type: string; currency: string; last_four: string } | null;
  cny_amount: number;
  normalized_monthly_cny: number;
  urgency_status: UrgencyStatus;
  remainingDays: number;
  child_count: number;
  required_child_count: number;
  completed_required_child_count: number;
  active_reminders: Array<{ id: string; reminder_days: number; trigger_date: string }>;
  cycle_available: boolean;
}

export interface DashboardStats {
  dueSoon: number;
  overdue: number;
  plannedThisMonth: number;
  actualThisMonth: number;
  monthlyNormalized: number;
  annualForecast: number;
  active: number;
}

export interface HistoryRow {
  id: string;
  item_id: string;
  action: string;
  scheduled_date: string;
  parent_due: string | null;
  amount: number;
  currency: string;
  cny_amount: number;
  note: string;
  created_at: string;
  occurrence_id: string | null;
  group_id: string | null;
  actual_amount: number | null;
  actual_currency: string | null;
  actual_cny_amount: number | null;
  previous_due_date: string | null;
  next_due_date: string | null;
  before_state: string | null;
  after_state: string | null;
  undone_at: string | null;
  item_name?: string;
  icon?: string;
  color?: string;
}

export interface OccurrenceRow {
  id: string;
  item_id: string;
  scheduled_date: string;
  status: "pending" | "completed" | "skipped" | "auto_renewed" | "overdue";
  actual_amount: number | null;
  actual_currency: string | null;
  actual_cny_amount: number | null;
  completed_at: string | null;
  note: string;
  new_due_date: string | null;
  group_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExchangeRateRow {
  currency: string;
  rate_to_cny: number;
  source: string;
  updated_at: string;
}

export interface ActiveReminderRow {
  id: string;
  item_id: string;
  scheduled_date: string;
  reminder_days: number;
  trigger_date: string;
  dismissed_at: string | null;
  created_at: string;
  name: string;
  icon: string;
  color: string;
  next_due_date: string;
  service_url: string;
  cycle_mode: CycleMode;
  window_start_date: string | null;
  window_days: number;
}

export interface SortModes {
  items: SortMode;
  accounts: SortMode;
  payments: SortMode;
}

export interface NotificationChannelPublic {
  id: string;
  name: string;
  provider: string;
  enabled: number;
  config: {
    baseUrl?: string;
    group?: string;
    sound?: string;
    icon?: string;
    keyConfigured?: boolean;
  };
  created_at: string;
  updated_at: string;
}

export interface ApiTokenStatus {
  configured: boolean;
  source: "web" | "env" | "none";
  preview: string;
  updatedAt: string | null;
  envConfigured: boolean;
}

export interface SecurityOverview {
  currentSessionId: string;
  sessions: Array<{
    id: string;
    ip_address: string;
    user_agent: string;
    created_at: string;
    last_seen_at: string | null;
    expires_at: string;
  }>;
  audits: Array<{
    id: string;
    username: string;
    success: number;
    ip_address: string;
    user_agent: string;
    reason: string;
    created_at: string;
  }>;
  lock: {
    failed_attempts: number;
    locked_until: string | null;
    last_failed_at: string | null;
  };
  policy: {
    maxFailures: number;
    lockMinutes: number;
  };
}
