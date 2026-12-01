# Renewal Hub 1.3.0 安装说明

这是一个不含任何个人数据库、账号、备份或 Bark Key 的干净源码与部署仓库。首次启动时数据库为空，只会在网页中引导创建管理员账号。

## 准备环境

宿主机需要 Docker Engine 24+、Docker Compose v2，以及一个长期保存 SQLite 数据的目录。把部署目录放在例如 `/opt/renewal-hub`，不需要创建或维护 `.env` 文件。

## 需要修改的参数

直接编辑根目录 `docker-compose.yaml` 顶部服务中的固定值：

- `ports` 中的 `9001:9001`：宿主机对外端口；改成 `9005:9001` 就从 `http://宿主机IP:9005` 访问，容器内部端口保持 `9001`。
- `volumes` 中的 `./data:/app/data`：必须长期保留的 SQLite 和 JSON 备份目录，可改成绝对路径，例如 `/opt/renewal-hub-data:/app/data`。
- `container_name`：同一台机器部署多个实例时使用不同名称。
- `TZ`、`COOKIE_SECURE`、`BACKUP_RETENTION_DAYS`：通常保持 `Asia/Shanghai`、`false`、`30` 即可。
- `RENEWAL_HUB_AUTH_DISABLED=false`：正式部署必须保持关闭；只有一次性、无敏感数据的预览实例才可以单独开启。

容器服务使用 UID/GID `1001:1001` 运行。若数据目录由 root 创建，请执行 `sudo chown -R 1001:1001 /opt/renewal-hub-data` 和 `sudo chmod 770 /opt/renewal-hub-data`。NAS 上只要该服务账号有读写权限即可。Compose 使用 bridge 网络（若需配合同机反向代理或 `cloudflared`，也可按需改成 `network_mode: host`），容器内部端口固定为 `9001`。

## 启动

使用 GHCR 预构建镜像（不需要 `.env`）：

    docker compose pull
    docker compose up -d
    docker compose ps

若在宿主机从源码构建（取消 `docker-compose.yaml` 中 `build: .` 注释）：

    docker compose up -d --build
    docker compose ps

首次打开对应端口时创建自己的管理员账号；不会创建预览账号或示例事项。

## 升级与回退

升级前执行 `docker compose stop`，再复制 Compose 中 `volumes` 映射的整个宿主机目录作为备份，然后运行 `docker compose pull && docker compose up -d`（或 `--build`）。失败时把 `volumes` 指回备份目录即可。不要单独删除 SQLite 的 `-wal` 或 `-shm` 文件。

## 常用命令

    docker compose ps
    docker compose logs -f --tail=100
    docker compose exec --user renewal renewal-hub node scripts/admin.mjs list
    docker compose exec --user renewal renewal-hub node scripts/admin.mjs reset-password
    docker compose exec --user renewal renewal-hub node scripts/admin.mjs unlock
    docker compose down

Compose 映射的数据目录和网页导出的 JSON 都是敏感数据。当前 SQLite 没有启用 SQLCipher，建议把数据目录放在 NAS 加密卷或宿主机加密磁盘中。
