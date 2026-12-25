import { createHash, randomBytes, randomUUID, scryptSync } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const dataDir = process.env.DATA_DIR || path.join(process.cwd(), "data");
const databasePath = path.join(dataDir, "renewal-hub.sqlite");

function usage() {
  console.log(`Renewal Hub 管理员恢复工具

用法：
  node scripts/admin.mjs list
  node scripts/admin.mjs create-admin 用户名
  node scripts/admin.mjs reset-password [用户名]
  node scripts/admin.mjs unlock [用户名]
  node scripts/admin.mjs generate-api-token
  node scripts/admin.mjs revoke-api-token

说明：
  list                查看现有管理员用户名
  create-admin        创建一个新的管理员账户
  reset-password      交互式重设密码，并让该账户的全部旧会话失效
  unlock              清除连续登录失败产生的临时锁定
  generate-api-token  生成新的 API Token（旧 Token 自动失效，明文仅本次显示）
  revoke-api-token    吊销当前网页/CLI 生成的 API Token
`);
}

function fail(message) {
  console.error(`错误：${message}`);
  process.exitCode = 1;
}

function passwordHash(password, salt) {
  return scryptSync(password, salt, 64).toString("hex");
}

function resolveUser(db, username) {
  if (username) {
    const user = db.prepare("SELECT id,username,created_at FROM users WHERE username=?").get(username);
    if (!user) throw new Error(`找不到管理员“${username}”`);
    return user;
  }

  const users = db.prepare("SELECT id,username,created_at FROM users ORDER BY created_at").all();
  if (users.length === 0) throw new Error("数据库中没有管理员");
  if (users.length > 1) throw new Error("存在多个管理员，请在命令末尾指定用户名；可先运行 list 查看");
  return users[0];
}

function hiddenQuestion(label) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("密码重设需要交互式终端，请不要通过命令参数或管道传递密码");
  }

  return new Promise((resolve, reject) => {
    let value = "";
    const stdin = process.stdin;
    const stdout = process.stdout;
    const previousRawMode = stdin.isRaw;

    function cleanup() {
      stdin.off("data", onData);
      stdin.setRawMode(Boolean(previousRawMode));
      stdin.pause();
    }

    function onData(chunk) {
      for (const character of String(chunk)) {
        if (character === "\u0003") {
          cleanup();
          stdout.write("\n");
          reject(new Error("操作已取消"));
          return;
        }
        if (character === "\r" || character === "\n") {
          cleanup();
          stdout.write("\n");
          resolve(value);
          return;
        }
        if (character === "\u007f" || character === "\b") {
          if (value.length > 0) {
            value = value.slice(0, -1);
            stdout.write("\b \b");
          }
          continue;
        }
        if (character >= " ") {
          value += character;
          stdout.write("•");
        }
      }
    }

    stdout.write(label);
    stdin.setEncoding("utf8");
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on("data", onData);
  });
}

async function confirmedPassword() {
  const password = await hiddenQuestion("请输入新密码（至少 8 个字符）：");
  if (password.length < 8) throw new Error("密码至少需要 8 个字符");
  const confirmation = await hiddenQuestion("请再次输入新密码：");
  if (password !== confirmation) throw new Error("两次输入的密码不一致");
  return password;
}

async function main() {
  const [command = "help", username] = process.argv.slice(2);
  if (command === "help" || command === "--help" || command === "-h") {
    usage();
    return;
  }
  if (!existsSync(databasePath)) {
    throw new Error(`找不到数据库：${databasePath}。请在项目目录运行，或正确设置 DATA_DIR`);
  }

  const db = new DatabaseSync(databasePath);
  db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
  try {
    if (command === "list") {
      const users = db.prepare("SELECT username,created_at FROM users ORDER BY created_at").all();
      if (users.length === 0) {
        console.log("当前没有管理员账户。");
        return;
      }
      console.log("现有管理员：");
      for (const user of users) console.log(`- ${user.username}（创建于 ${user.created_at}）`);
      return;
    }

    if (command === "create-admin") {
      const requestedUsername = username?.trim();
      if (!requestedUsername || requestedUsername.length < 2) {
        throw new Error("请在命令末尾提供至少 2 个字符的管理员用户名");
      }
      if (requestedUsername.length > 120) throw new Error("用户名不能超过 120 个字符");
      const existing = db.prepare("SELECT 1 FROM users WHERE username=?").get(requestedUsername);
      if (existing) throw new Error(`管理员“${requestedUsername}”已经存在`);
      console.log(`即将创建管理员“${requestedUsername}”。`);
      const password = await confirmedPassword();
      const salt = randomBytes(16).toString("hex");
      db.prepare("INSERT INTO users (id,username,password_hash,password_salt,created_at) VALUES (?,?,?,?,?)")
        .run(randomUUID(), requestedUsername, passwordHash(password, salt), salt, new Date().toISOString());
      console.log(`管理员“${requestedUsername}”已创建。`);
      return;
    }

    if (command === "unlock") {
      const user = resolveUser(db, username);
      db.prepare("DELETE FROM login_locks WHERE username=?").run(user.username);
      console.log(`管理员“${user.username}”的登录锁定已清除。`);
      return;
    }

    if (command === "reset-password") {
      const user = resolveUser(db, username);
      console.log(`即将重设管理员“${user.username}”的密码。`);
      const password = await confirmedPassword();

      const salt = randomBytes(16).toString("hex");
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare("UPDATE users SET password_hash=?,password_salt=? WHERE id=?")
          .run(passwordHash(password, salt), salt, user.id);
        db.prepare("DELETE FROM sessions WHERE user_id=?").run(user.id);
        db.prepare("DELETE FROM login_locks WHERE username=?").run(user.username);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      console.log(`密码已更新；管理员“${user.username}”的旧登录会话已全部失效。`);
      return;
    }

    if (command === "generate-api-token") {
      const token = `rh_tok_${randomBytes(24).toString("base64url")}`;
      const hash = createHash("sha256").update(token).digest("hex");
      const preview = `${token.slice(0, 11)}...${token.slice(-4)}`;
      const updatedAt = new Date().toISOString();

      db.exec("BEGIN IMMEDIATE");
      try {
        const upsert = db.prepare(
          "INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        );
        upsert.run("api_token_hash", hash);
        upsert.run("api_token_preview", preview);
        upsert.run("api_token_updated_at", updatedAt);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }

      console.log("已生成新的 API Token（仅本次显示，旧的网页/CLI Token 已失效）：");
      console.log(token);
      console.log("调用请求头：Authorization: Bearer <Token>");
      return;
    }

    if (command === "revoke-api-token") {
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare("DELETE FROM settings WHERE key IN (?,?,?)").run(
          "api_token_hash",
          "api_token_preview",
          "api_token_updated_at",
        );
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      console.log("当前网页/CLI 生成的 API Token 已吊销。");
      return;
    }

    throw new Error(`未知命令“${command}”`);
  } finally {
    db.close();
  }
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
