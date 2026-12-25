# 续期面板 · Renewal Hub

一个自托管的个人续期管理面板，用来统一管理订阅、会员、服务器、域名、礼品卡充值和周期领取任务。

## V1.3 正式版功能

- 自动续费、手动续费、周期任务和一次性提醒
- 固定日期、自然月内完成一次、滚动窗口内完成一次、自然年、固定天数和固定周数周期
- 常用周期提供“每六个月”快捷规则，适合手机号短信保号等半年一次的任务
- 自然月和滚动窗口任务直接显示本期/下一期起止日期；完成后自动切换到下一领取窗口
- 域名等事项支持“到期前窗口续期”：填写到期日和开放天数（如 180 天），窗口内完成后自动顺延下一有效期
- 每一期独立记录，完成时可填写实付金额、币种、备注和新的到期日期
- 礼品卡等前置任务进度；必须任务未完成时，主订阅不会默认跨期
- 180、30、7、3、1 天等独立提醒节点，可逐条处理
- 支持 Bark 推送：可在设置中填写设备 Key，提醒到达后自动发送到 iPhone，并支持测试推送
- 完成、自动扣款、跳过和撤销记录
- 账号档案、地区、平台、支付方式和服务入口管理
- 多币种金额、人民币估值、月均成本、年度预计与实际支出
- 日历、全局历史、隐私模式、CSV 批量导入和完整分类管理
- 登录审计、当前会话列表、其他设备下线，以及连续失败锁定
- JSON 导入导出、导入前备份、每日自动备份和 SQLite 数据迁移
- 明暗主题、桌面多列布局和手机响应式布局
- 更紧凑清晰的首页信息层级、更大的正文字号和宽屏三列事项卡
- 统一主页、二级菜单、弹窗和高级设置的表单层级、字号、选择控件与操作分组
- 网页内选择菜单，避免操作系统原生弹窗字体不一致
- 网页内选择菜单使用高不透明度面板，长列表滚动时仍保持清晰可读
- 默认提醒节点为提前 3 天和 1 天；单项仍可自定义更多提醒节点
- 首页事项、账号档案和支付方式支持手动上下调整，也支持按规则自动排序；首页手动模式可直接拖动卡片，顺序保存在数据库中
- 新增事项按“基础信息 / 高级规则”分层，并为四种事项类型提供使用说明
- 归档、移入回收站、撤销和恢复备份增加更明确的语义与确认保护
- Docker 终端管理员账户查看、密码重设与登录解锁工具

## Docker 部署

需要 Docker Engine 和 Docker Compose 插件。

### 方式一：使用 GHCR 预构建镜像（推荐）

```bash
docker compose pull
docker compose up -d
```

默认镜像地址为 `ghcr.io/richany/renewal-hub:latest`（支持 `linux/amd64` 与 `linux/arm64`）。

### 方式二：从源码本地构建

取消 `docker-compose.yaml` 中 `build: .` 的注释（或移除 `image` 行）后执行：

```bash
docker compose up -d --build
```

打开 `http://设备IP:9001`。首次访问会要求创建你的管理员账号；正式版不会自动创建预览账号，也不会写入演示事项。

如需修改部署参数，直接编辑根目录的 `docker-compose.yaml` 中的固定值：宿主机端口 `9001:9001`、数据目录 `./data:/app/data`、时区 `Asia/Shanghai`、`COOKIE_SECURE` 和自动备份保留天数。修改宿主机端口时只改冒号左侧，例如 `9005:9001`；容器内部端口保持 `9001`。`RENEWAL_HUB_AUTH_DISABLED` 固定为 `false`，不要在正式部署中开启。

## 历史版本升级

正式版会在第一次启动时自动执行数据库迁移，已有事项、历史和管理员不会被清空。仍建议升级前保留一份 `data/`：

```bash
docker compose down
cp -a data data-backup
docker compose pull && docker compose up -d
```

升级成功后，设置页会显示登录会话、登录审计和新的备份状态。

## 数据与备份

- `data/renewal-hub.sqlite`：主数据库
- `data/backups/automatic-YYYY-MM-DD.json`：每日自动备份
- `data/backups/before-import-*.json`：导入前保护性备份

容器不会再把宿主机数据目录递归改成容器服务用户的所有者。首次部署或更换 NAS 后，请让运行容器的服务 UID/GID（默认 `1001:1001`）对 Compose 中的数据映射目录具有读写权限；目录所有者可以继续保持为你的 NAS 账号。这样重启和升级不会把目录显示成其他 NAS 用户。

自动备份默认保留 30 天，可直接在根目录 `docker-compose.yaml` 的 `BACKUP_RETENTION_DAYS` 环境值中调整为 1～365 天。网页设置中也可以手动导出或恢复 JSON。

### 数据库加密说明

当前使用的是 Node.js 内置 SQLite，`data/renewal-hub.sqlite` 本身没有启用 SQLCipher 加密；数据库文件和 JSON 备份都应按“持有文件即可读取内容”来保护。管理员密码只保存为带随机盐的哈希，邮箱、备注和事项内容不是加密字段。

Bark 设备 Key 会保存在数据库配置中，并随网页 JSON 导出一起备份；请把导出文件和 `data/` 目录视为敏感凭据，避免放到公开目录。

如果 NAS 支持加密卷或加密共享文件夹，优先在 NAS/宿主机层开启，并把整个 `data/` 映射目录放在加密存储中。不要在容器运行时直接给 SQLite 文件加密或改名；应用级 SQLCipher 需要单独的迁移、密钥托管和回滚演练，不能用普通改 Compose 的方式无损开启。

## 登录保护

- 密码使用带随机盐的 scrypt 保存
- Session Token 只以 SHA-256 摘要形式存入数据库
- Cookie 使用 `HttpOnly` 和 `SameSite=Strict`
- 连续登录失败 5 次后锁定 15 分钟
- 设置页可以查看成功/失败记录、当前登录设备，并下线其他会话

### API Token（供 Muse 等外部工具调用）

- 在网页「设置 → API Token」中一键生成或吊销，也可在环境变量中配置 `API_TOKEN` 作为默认值（网页生成后会覆盖环境变量）。
- 数据库仅保存 Token 的 SHA-256 哈希和脱敏预览，明文仅在生成时展示一次。
- 调用方式：在请求头携带 `Authorization: Bearer <Token>`，可直接读写 `/api/items`、`/api/insights`、`/api/reminders`、`/api/accounts`、`/api/categories`、`/api/payment-methods` 等业务接口。
- 高危接口（`/api/auth/security`、`/api/auth/sessions/*`、`/api/backup`、`/api/notifications/channels`、`/api/settings/api-token`）拒绝 API Token 访问（返回 HTTP `403`），仅限网页登录操作。
- 也可在容器命令行直接生成/吊销：
  ```bash
  docker compose exec --user renewal renewal-hub node scripts/admin.mjs generate-api-token
  docker compose exec --user renewal renewal-hub node scripts/admin.mjs revoke-api-token
  ```

### 忘记管理员账户

出于安全考虑，网页端不提供免验证的密码找回入口。请先登录 Docker 宿主机，进入项目目录，再使用容器内恢复工具：

```bash
# 查看管理员用户名
docker compose exec --user renewal renewal-hub node scripts/admin.mjs list

# 创建额外管理员
docker compose exec --user renewal renewal-hub node scripts/admin.mjs create-admin 用户名

# 交互式重设密码；密码不会出现在命令历史中，完成后旧会话全部失效
docker compose exec --user renewal renewal-hub node scripts/admin.mjs reset-password

# 清除连续失败造成的临时锁定
docker compose exec --user renewal renewal-hub node scripts/admin.mjs unlock
```

如果数据库里有多个管理员，请把用户名加在 `reset-password` 或 `unlock` 命令末尾。

本项目默认面向可信局域网环境。不要在备注中保存第三方服务密码、完整银行卡号或验证码。

## 汇率

参考汇率来自 [Frankfurter](https://frankfurter.dev/)，按日更新并缓存；网络不可用时继续使用最近一次成功结果。单个事项可以设置固定汇率或固定人民币金额。

## 本地开发与检查

需要 Node.js 24+：

```bash
npm ci
npm test
npm run lint
npm run build
```

## 设计说明

视觉与信息层级受到开源项目 [Komari-Glass](https://github.com/imengying/Komari-Glass) 启发；本项目为独立实现，不依赖 Komari 服务端。相关说明见 `THIRD_PARTY_NOTICES.md`。
