# Renewal Hub 项目进展（PROGRESS）

## 当前版本
- **v1.3.0**（2026-12-01 完成完整源码工程整理并托管至 GitHub）

## 已完成架构与功能
- **技术栈**：Next.js 16（Standalone 模式）+ React 19 + TypeScript + Node.js 24+ 内置 `node:sqlite` + CSS Glassmorphism 主题
- **核心后端（`lib/` + `instrumentation.ts` + `app/api/`）**：
  - 6 步 SQLite 数据库迁移体系（`users` / `sessions` / `login_audit` / `login_locks` / `categories` / `accounts` / `payment_methods` / `items` / `occurrences` / `history` / `reminder_events` / `notification_channels` / `notification_deliveries` / `exchange_rates` / `settings`）
  - 27 个 `/api/*` 接口（认证与会话审计、API Token 管理、事项增删改查/执行动作/拖拽重排、账号档案/重排、支付方式/重排、分类、历史、洞察统计、汇率、提醒、Bark 通知渠道、排序设置、回收站、JSON 备份恢复）
  - 支持 Bearer API Token 鉴权（`Authorization: Bearer <Token>`，数据库仅存 SHA-256 哈希），可读写业务接口，屏蔽登录安全、备份恢复、提醒渠道和 Token 管理等高危接口（返回 HTTP 403）
  - 后台调度器（每 15 分钟自动滚动窗口、自动续费处理、生成提醒、发送 Bark 推送、每日自动备份与过期清理、Frankfurter 汇率缓存更新）
- **前端界面（`app/` + `components/`）**：
  - 首页看板（统计卡片、搜索筛选、手动拖拽/上下排序、自动排序）、日历、历史（搜索/筛选/撤销）、资料管理（账号/支付方式/分类/CSV 导入）、设置（版本、汇率、备份、Bark 配置与测试、会话审计与下线）
  - 明暗主题切换与全局/单项隐私模式
- **交付与自动化**：
  - `Dockerfile`（UID/GID `1001:1001`、只读兼容、`docker-entrypoint.sh`、`scripts/admin.mjs`）
  - `.github/workflows/container.yml`：自动执行 `lint`、`test`、`build`、容器冒烟测试（`scripts/docker-smoke.mjs`），并发布多架构镜像至 `ghcr.io/richany/renewal-hub`

## 下一步计划（多设备接力）
- 生产环境升级切换为 GitHub 自动构建镜像前，请先备份持久化 `data` 目录，再将 `compose.yaml` 中的 `image:` 指向 `ghcr.io/richany/renewal-hub:latest`
- 后续新功能优先在分支开发并通过 PR 验证 CI 后合并到 `main`
