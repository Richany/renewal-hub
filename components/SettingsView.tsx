"use client";

import {
  Bell,
  BellRing,
  Check,
  CircleDollarSign,
  Copy,
  Download,
  KeyRound,
  LockKeyhole,
  LogOut,
  RefreshCw,
  Terminal,
  Trash2,
  Upload,
  UsersRound,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type {
  ApiTokenStatus,
  ExchangeRateRow,
  NotificationChannelPublic,
  SecurityOverview,
} from "@/lib/types";
import { APP_VERSION, apiFetch } from "./constants";
import { PageTitle } from "./ui";

export function SettingsView({
  rates,
  onLogout,
  notify,
}: {
  rates: ExchangeRateRow[];
  onLogout: () => void;
  notify: (message: string) => void;
}) {
  const [security, setSecurity] = useState<SecurityOverview | null>(null);
  const [apiTokenStatus, setApiTokenStatus] = useState<ApiTokenStatus | null>(null);
  const [generatedToken, setGeneratedToken] = useState("");
  const [channels, setChannels] = useState<NotificationChannelPublic[]>([]);
  const [bark, setBark] = useState({
    id: "bark-default",
    enabled: false,
    baseUrl: "https://api.day.app",
    key: "",
    keyConfigured: false,
    group: "Renewal Hub",
    sound: "",
    icon: "",
  });

  const loadSettingsData = useCallback(() => {
    void apiFetch<SecurityOverview>("/api/auth/security").then(setSecurity);
    void apiFetch<ApiTokenStatus>("/api/settings/api-token").then(setApiTokenStatus);
    void apiFetch<{ channels: NotificationChannelPublic[] }>("/api/notifications/channels").then(
      (res) => {
        setChannels(res.channels);
        const barkChannel = res.channels.find((c) => c.provider === "bark");
        if (barkChannel) {
          setBark((prev) => ({
            ...prev,
            id: barkChannel.id,
            enabled: !!barkChannel.enabled,
            baseUrl: barkChannel.config?.baseUrl || prev.baseUrl,
            group: barkChannel.config?.group || prev.group,
            sound: barkChannel.config?.sound || "",
            icon: barkChannel.config?.icon || "",
            keyConfigured: !!barkChannel.config?.keyConfigured,
            key: "",
          }));
        }
      },
    );
  }, []);

  useEffect(() => {
    loadSettingsData();
  }, [loadSettingsData]);

  function setBarkField<K extends keyof typeof bark>(key: K, value: (typeof bark)[K]) {
    setBark((prev) => ({ ...prev, [key]: value }));
  }

  async function restoreBackup(file: File) {
    if (
      !confirm(
        "恢复备份会覆盖当前事项、账号、分类和支付方式。确定继续吗？建议先导出一份当前备份。",
      )
    ) {
      return;
    }
    const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
    await apiFetch("/api/backup", {
      method: "POST",
      body: JSON.stringify(parsed),
    });
    notify("备份已经恢复，正在刷新数据");
    location.reload();
  }

  async function saveBark() {
    try {
      await apiFetch("/api/notifications/channels", {
        method: "POST",
        body: JSON.stringify({
          id: bark.id,
          name: "Bark 推送",
          provider: "bark",
          enabled: bark.enabled,
          config: {
            baseUrl: bark.baseUrl,
            key: bark.key,
            group: bark.group,
            sound: bark.sound,
            icon: bark.icon,
          },
        }),
      });
      setBarkField("key", "");
      notify("Bark 设置已保存");
      loadSettingsData();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Bark 设置保存失败");
    }
  }

  async function testBark() {
    try {
      await apiFetch("/api/notifications/channels", {
        method: "POST",
        body: JSON.stringify({ action: "test", id: bark.id }),
      });
      notify("Bark 测试推送已发送");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Bark 测试推送失败");
    }
  }

  async function generateToken() {
    if (
      apiTokenStatus?.source === "web" &&
      !confirm("重新生成会立即使当前 API Token 失效，确定继续吗？")
    ) {
      return;
    }
    try {
      const res = await apiFetch<{ token: string; status: ApiTokenStatus }>(
        "/api/settings/api-token",
        {
          method: "POST",
          body: JSON.stringify({ action: "generate" }),
        },
      );
      setGeneratedToken(res.token);
      setApiTokenStatus(res.status);
      notify("API Token 已生成，请及时复制保存");
    } catch (err) {
      notify(err instanceof Error ? err.message : "生成 API Token 失败");
    }
  }

  async function revokeToken() {
    if (!confirm("吊销后使用该网页 API Token 的客户端将无法访问，确定继续吗？")) {
      return;
    }
    try {
      const res = await apiFetch<{ status: ApiTokenStatus }>("/api/settings/api-token", {
        method: "POST",
        body: JSON.stringify({ action: "revoke" }),
      });
      setGeneratedToken("");
      setApiTokenStatus(res.status);
      notify("网页 API Token 已吊销");
    } catch (err) {
      notify(err instanceof Error ? err.message : "吊销 API Token 失败");
    }
  }

  async function copyGeneratedToken() {
    if (!generatedToken) return;
    try {
      await navigator.clipboard.writeText(generatedToken);
      notify("已复制 API Token");
    } catch {
      notify("复制失败，请手动选中上方 Token 复制");
    }
  }

  return (
    <section className="page-section settings-page">
      <PageTitle title="系统设置" subtitle="版本信息、汇率、备份、提醒渠道和登录安全" />

      <section className="version-card glass-panel" aria-label="当前版本信息">
        <span className="version-symbol">{APP_VERSION}</span>
        <div className="version-copy">
          <small>当前运行版本</small>
          <strong>Renewal Hub {APP_VERSION}</strong>
        </div>
      </section>

      <div className="settings-grid">
        <section className="settings-card glass-panel">
          <h3>
            <CircleDollarSign size={17} />
            汇率
          </h3>
          <p>在线汇率失败时自动使用最近缓存；也可以在事项中固定汇率。</p>
          <div className="rate-list">
            {rates.slice(0, 12).map((rate) => (
              <span key={rate.currency}>
                <strong>{rate.currency}</strong>
                <em>{rate.rate_to_cny.toFixed(4)}</em>
              </span>
            ))}
          </div>
          <button
            className="secondary-button"
            onClick={async () => {
              await apiFetch("/api/rates", { method: "POST", body: "{}" });
              notify("汇率已刷新");
            }}
          >
            <RefreshCw size={15} />
            立即刷新
          </button>
        </section>

        <section className="settings-card glass-panel">
          <h3>
            <Download size={17} />
            数据备份
          </h3>
          <p>系统每天自动保留一份备份，最多保留 30 天；也可以随时手动导出。</p>
          <div className="button-row">
            <a className="secondary-button" href="/api/backup">
              <Download size={15} />
              导出 JSON
            </a>
            <label className="secondary-button">
              <Upload size={15} />
              恢复备份
              <input
                hidden
                type="file"
                accept="application/json"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void restoreBackup(file);
                }}
              />
            </label>
          </div>
        </section>

        <section className="settings-card glass-panel span-2-card">
          <h3>
            <BellRing size={17} />
            提醒渠道
          </h3>
          <p>网页提醒始终启用。Bark 会在提醒节点到达后自动发送到你的 iPhone，服务端每 15 分钟检查一次。</p>
          <div className="channel-list">
            {channels.map((channel) => (
              <span key={channel.id}>
                <Bell size={15} />
                <strong>{channel.name}</strong>
                <em>{channel.enabled ? "已启用" : "未启用"}</em>
              </span>
            ))}
          </div>

          <div className="bark-config">
            <div className="bark-config-heading">
              <div>
                <strong>Bark 推送</strong>
                <small>
                  {bark.keyConfigured
                    ? "设备 Key 已保存，留空即可保持"
                    : "填写 Bark App 中复制的设备 Key"}
                </small>
              </div>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={bark.enabled}
                  onChange={(event) => setBarkField("enabled", event.target.checked)}
                />
                <strong>启用</strong>
              </label>
            </div>
            <div className="form-grid">
              <label>
                Bark 服务地址
                <input
                  value={bark.baseUrl}
                  onChange={(event) => setBarkField("baseUrl", event.target.value)}
                  placeholder="https://api.day.app"
                />
              </label>
              <label>
                设备 Key
                <input
                  type="password"
                  value={bark.key}
                  onChange={(event) => setBarkField("key", event.target.value)}
                  placeholder={bark.keyConfigured ? "已保存，留空保持不变" : "粘贴 Bark Key"}
                  autoComplete="new-password"
                />
              </label>
              <label>
                推送分组
                <input
                  value={bark.group}
                  onChange={(event) => setBarkField("group", event.target.value)}
                  placeholder="Renewal Hub"
                />
              </label>
              <label>
                声音（可选）
                <input
                  value={bark.sound}
                  onChange={(event) => setBarkField("sound", event.target.value)}
                  placeholder="留空使用 Bark 默认声音"
                />
              </label>
            </div>
            <div className="button-row">
              <button className="primary-button" onClick={() => void saveBark()}>
                <Check size={15} />
                保存 Bark 设置
              </button>
              <button
                className="secondary-button"
                disabled={!bark.keyConfigured}
                onClick={() => void testBark()}
              >
                <Bell size={15} />
                发送测试
              </button>
            </div>
            <small className="field-help">
              推送内容包含事项名称、剩余或逾期天数、计划日期和领取窗口；若事项填写了服务入口，点击通知还可以直接打开该网址。
            </small>
          </div>
        </section>

        <section className="settings-card glass-panel span-2-card">
          <h3>
            <KeyRound size={17} />
            API Token
          </h3>
          <p>
            供 Muse 等外部客户端通过 Bearer Token 鉴权读写订阅、提醒、统计等业务接口；登录安全、备份恢复、提醒渠道和 Token 管理接口仅限网页登录后操作。
          </p>
          <div className="channel-list">
            <span>
              <KeyRound size={15} />
              <strong>
                {apiTokenStatus?.source === "web"
                  ? `网页生成（${apiTokenStatus.preview}）`
                  : apiTokenStatus?.source === "env"
                    ? apiTokenStatus.preview
                    : "尚未配置 Token"}
              </strong>
              <em>{apiTokenStatus?.configured ? "已启用" : "未配置"}</em>
            </span>
          </div>
          <div className="button-row">
            <button className="primary-button" onClick={() => void generateToken()}>
              <KeyRound size={15} />
              {apiTokenStatus?.source === "web" ? "重新生成 API Token" : "生成 API Token"}
            </button>
            {apiTokenStatus?.source === "web" && (
              <button
                className="secondary-button danger-text"
                onClick={() => void revokeToken()}
              >
                <Trash2 size={15} />
                吊销网页 Token
              </button>
            )}
          </div>
          {generatedToken && (
            <div className="token-reveal">
              <strong>新生成的 API Token（仅展示这一次，离开或刷新后不再回显）</strong>
              <div className="token-reveal-row">
                <code>{generatedToken}</code>
                <button
                  className="secondary-button compact"
                  onClick={() => void copyGeneratedToken()}
                >
                  <Copy size={14} />
                  复制
                </button>
              </div>
            </div>
          )}
          <small className="field-help">
            请求头携带 Authorization: Bearer &lt;Token&gt;，可直接读写 /api/items、/api/insights、/api/reminders 等业务接口；也可通过环境变量 API_TOKEN 配置初始 Token（网页生成后会覆盖环境变量）。
          </small>
        </section>

        <section className="settings-card glass-panel span-2-card">
          <h3>
            <LockKeyhole size={17} />
            登录状态与审计
          </h3>
          <p>
            连续失败 5 次锁定 15 分钟。当前累计失败：{security?.lock.failed_attempts || 0} 次。
          </p>
          <div className="security-columns">
            <div>
              <h4>当前会话</h4>
              {security?.sessions.map((session) => (
                <div key={session.id} className="security-row">
                  <div>
                    <strong>
                      {session.id === security.currentSessionId ? "当前设备" : "其他设备"}
                    </strong>
                    <small>
                      {session.ip_address || "本机"} ·{" "}
                      {String(session.user_agent || "未知设备").slice(0, 70)}
                    </small>
                  </div>
                  {session.id !== security.currentSessionId && (
                    <button
                      className="secondary-button compact"
                      onClick={async () => {
                        await apiFetch(`/api/auth/sessions/${session.id}`, {
                          method: "DELETE",
                        });
                        loadSettingsData();
                      }}
                    >
                      下线
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div>
              <h4>最近登录</h4>
              {security?.audits.slice(0, 8).map((audit) => (
                <div key={audit.id} className="audit-row">
                  <span className={audit.success ? "status-dot green" : "status-dot red"} />
                  <div>
                    <strong>{audit.success ? "登录成功" : "登录失败"}</strong>
                    <small>
                      {audit.ip_address || "本机"} ·{" "}
                      {new Date(String(audit.created_at)).toLocaleString("zh-CN")}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="button-row">
            <button
              className="secondary-button"
              onClick={async () => {
                await apiFetch("/api/auth/security", {
                  method: "POST",
                  body: JSON.stringify({ action: "revoke_others" }),
                });
                loadSettingsData();
                notify("其他会话已下线");
              }}
            >
              <UsersRound size={15} />
              下线其他设备
            </button>
            <button className="secondary-button danger-text" onClick={onLogout}>
              <LogOut size={15} />
              退出当前账号
            </button>
          </div>
          <div className="recovery-note">
            <Terminal size={19} />
            <div>
              <strong>管理员账户恢复</strong>
              <p>
                网页端不会提供免验证重置入口。忘记用户名或密码时，请登录部署服务器，在项目目录执行以下命令；重设密码后所有旧会话都会自动失效。
              </p>
              <code>docker compose exec --user renewal renewal-hub node scripts/admin.mjs</code>
            </div>
          </div>
        </section>
      </div>
    </section>
  );
}
