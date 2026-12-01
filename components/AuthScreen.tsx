"use client";

import { RefreshCw, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { apiFetch } from "./constants";

export interface AuthState {
  loading: boolean;
  needsSetup: boolean;
  user: { id: string; username: string } | null;
}

export function AuthScreen({
  state,
  onDone,
}: {
  state: AuthState;
  onDone: () => void;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await apiFetch(state.needsSetup ? "/api/auth/setup" : "/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-screen">
      <div className="ambient ambient-one" />
      <section className="auth-card glass-panel">
        <div className="auth-brand">
          <span className="brand-mark large">
            <RefreshCw size={24} strokeWidth={2.4} />
          </span>
          <div>
            <h1>续期面板</h1>
            <p>Renewal Hub</p>
          </div>
        </div>
        <h2>{state.needsSetup ? "创建管理员" : "欢迎回来"}</h2>
        <p className="muted">
          {state.needsSetup
            ? "仅需一次，数据只保存在你的设备上。"
            : "登录后查看你的续期与周期任务。"}
        </p>
        <form onSubmit={handleSubmit} className="stack-form">
          <label>
            用户名
            <input
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
              autoFocus
            />
          </label>
          <label>
            密码
            <input
              type="password"
              autoComplete={state.needsSetup ? "new-password" : "current-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={8}
              required
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="primary-button full" disabled={submitting}>
            {submitting && <RefreshCw className="spin" size={16} />}
            {state.needsSetup ? "创建并进入" : "登录"}
          </button>
        </form>
        <p className="auth-foot">
          <ShieldCheck size={14} /> 连续失败 5 次将临时锁定 15 分钟
        </p>
        {!state.needsSetup && (
          <p className="auth-recovery">
            忘记管理员账户？请在部署服务器的终端中使用管理员恢复命令。
          </p>
        )}
      </section>
    </main>
  );
}
