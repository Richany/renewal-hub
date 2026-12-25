import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout } from "node:timers/promises";

const image = process.argv[2] || "renewal-hub:smoke";
const suffix = randomBytes(6).toString("hex");
const container = `renewal-hub-smoke-${suffix}`;
const volume = `${container}-data`;

function docker(args, required = true) {
  const result = spawnSync("docker", args, { encoding: "utf8", timeout: 120_000 });
  if (required && (result.error || result.status !== 0)) {
    throw new Error(`docker ${args[0]} failed: ${result.error?.message || result.stderr}`);
  }
  return result.stdout?.trim() || "";
}

async function waitHealthy() {
  let baseUrl = "";
  for (let attempt = 0; attempt < 45; attempt++) {
    try {
      if (!baseUrl) {
        const mapped = docker(["port", container, "9001/tcp"]).split("\n")[0];
        if (mapped) baseUrl = `http://${mapped}`;
      }
      if (baseUrl) {
        const response = await fetch(`${baseUrl}/api/auth/status`, {
          signal: AbortSignal.timeout(2000),
        });
        if (response.ok) return baseUrl;
      }
    } catch {
      // retry until timeout
    }
    await setTimeout(1000);
  }
  const containerLogs = docker(["logs", container], false);
  const psStatus = docker(["ps", "-a", "--filter", `name=${container}`, "--format", "{{.Status}}"], false);
  throw new Error(`Container did not become healthy (status: ${psStatus})\nLogs:\n${containerLogs}`);
}

async function apiRequest(baseUrl, path, expectedStatus, { method = "GET", body, cookie } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    signal: AbortSignal.timeout(10_000),
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.equal(response.status, expectedStatus, `${method} ${path}`);
  const data = await response.json();
  return { data, setCookie: response.headers.get("set-cookie") || "" };
}

function startContainer() {
  docker([
    "run",
    "-d",
    "--name",
    container,
    "--read-only",
    "--tmpfs",
    "/tmp:rw,noexec,nosuid,size=64m",
    "--cap-drop",
    "ALL",
    "--cap-add",
    "SETUID",
    "--cap-add",
    "SETGID",
    "--security-opt",
    "no-new-privileges:true",
    "--init",
    "-p",
    "127.0.0.1::9001",
    "-v",
    `${volume}:/app/data`,
    "-e",
    "TZ=Asia/Shanghai",
    "-e",
    "DATA_DIR=/app/data",
    "-e",
    "COOKIE_SECURE=false",
    "-e",
    "BACKUP_RETENTION_DAYS=30",
    "-e",
    "RENEWAL_HUB_AUTH_DISABLED=false",
    image,
  ]);
}

try {
  docker(["volume", "create", volume]);
  docker([
    "run",
    "--rm",
    "--user",
    "root",
    "--entrypoint",
    "sh",
    "-v",
    `${volume}:/app/data`,
    image,
    "-c",
    "chown -R 1001:1001 /app/data && chmod 770 /app/data",
  ]);

  startContainer();
  let baseUrl = await waitHealthy();

  const homeResponse = await fetch(`${baseUrl}/`, { signal: AbortSignal.timeout(10_000) });
  assert.equal(homeResponse.status, 200);
  const html = await homeResponse.text();
  assert.ok(html.includes("续期面板"), "Home page should render title");

  const initialStatus = await apiRequest(baseUrl, "/api/auth/status", 200);
  assert.equal(initialStatus.data.needsSetup, true);
  assert.equal(initialStatus.data.user, null);

  await apiRequest(baseUrl, "/api/items", 401);

  const password = randomBytes(16).toString("hex");
  const setupRes = await apiRequest(baseUrl, "/api/auth/setup", 200, {
    method: "POST",
    body: { username: "smokeadmin", password },
  });
  assert.equal(setupRes.data.user.username, "smokeadmin");
  const cookie = setupRes.setCookie.split(";")[0];
  assert.match(cookie, /^renewal_hub_session=/);

  const created = await apiRequest(baseUrl, "/api/items", 201, {
    method: "POST",
    cookie,
    body: {
      name: "Smoke Test Subscription",
      type: "manual",
      next_due_date: "2027-01-15",
      amount: 99,
      currency: "CNY",
      cycle_unit: "month",
      cycle_interval: 1,
      cycle_mode: "fixed",
    },
  });
  assert.ok(created.data.id);

  const itemsRes = await apiRequest(baseUrl, "/api/items", 200, { cookie });
  assert.equal(itemsRes.data.items.length, 1);
  assert.equal(itemsRes.data.items[0].name, "Smoke Test Subscription");

  const tokenGenRes = await apiRequest(baseUrl, "/api/settings/api-token", 200, {
    method: "POST",
    cookie,
    body: { action: "generate" },
  });
  const apiToken = String(tokenGenRes.data.token || "");
  assert.match(apiToken, /^rh_tok_/);

  const bearerHeaders = { Authorization: `Bearer ${apiToken}` };
  const tokenGetRes = await fetch(`${baseUrl}/api/items`, {
    signal: AbortSignal.timeout(10_000),
    headers: bearerHeaders,
  });
  assert.equal(tokenGetRes.status, 200);
  const tokenGetData = await tokenGetRes.json();
  assert.equal(tokenGetData.items.length, 1);

  const tokenCreateRes = await fetch(`${baseUrl}/api/items`, {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: { ...bearerHeaders, "content-type": "application/json" },
    body: JSON.stringify({
      name: "Smoke API Token Item",
      type: "manual",
      next_due_date: "2027-02-01",
      amount: 10,
      currency: "CNY",
      cycle_unit: "month",
      cycle_interval: 1,
      cycle_mode: "fixed",
    }),
  });
  assert.equal(tokenCreateRes.status, 201);

  for (const blockedPath of [
    "/api/backup",
    "/api/auth/security",
    "/api/settings/api-token",
    "/api/notifications/channels",
  ]) {
    const blockedRes = await fetch(`${baseUrl}${blockedPath}`, {
      signal: AbortSignal.timeout(10_000),
      headers: bearerHeaders,
    });
    assert.equal(blockedRes.status, 403, `API Token must be blocked on ${blockedPath}`);
  }

  docker(["restart", container]);
  baseUrl = await waitHealthy();

  const afterRestartStatus = await apiRequest(baseUrl, "/api/auth/status", 200, { cookie });
  assert.equal(afterRestartStatus.data.needsSetup, false);
  assert.equal(afterRestartStatus.data.user.username, "smokeadmin");

  const afterRestartItems = await apiRequest(baseUrl, "/api/items", 200, { cookie });
  assert.equal(afterRestartItems.data.items.length, 2);
  assert.ok(afterRestartItems.data.items.some((item) => item.id === created.data.id));

  const afterRestartTokenRes = await fetch(`${baseUrl}/api/items`, {
    signal: AbortSignal.timeout(10_000),
    headers: bearerHeaders,
  });
  assert.equal(afterRestartTokenRes.status, 200);

  const adminList = docker([
    "exec",
    "--user",
    "renewal",
    container,
    "node",
    "scripts/admin.mjs",
    "list",
  ]);
  assert.ok(adminList.includes("smokeadmin"), "admin.mjs list should output smokeadmin");

  const cliTokenOutput = docker([
    "exec",
    "--user",
    "renewal",
    container,
    "node",
    "scripts/admin.mjs",
    "generate-api-token",
  ]);
  const cliTokenMatch = cliTokenOutput.match(/^(rh_tok_[A-Za-z0-9_-]+)$/m);
  assert.ok(cliTokenMatch, "admin.mjs generate-api-token should print a rh_tok_ token");
  const cliHeaders = { Authorization: `Bearer ${cliTokenMatch[1]}` };
  const cliGetRes = await fetch(`${baseUrl}/api/items`, {
    signal: AbortSignal.timeout(10_000),
    headers: cliHeaders,
  });
  assert.equal(cliGetRes.status, 200);
  const cliBlockedRes = await fetch(`${baseUrl}/api/backup`, {
    signal: AbortSignal.timeout(10_000),
    headers: cliHeaders,
  });
  assert.equal(cliBlockedRes.status, 403);

  console.log("PASS container smoke test: setup, auth cookie, item persistence across restart, admin CLI");
} finally {
  docker(["rm", "-f", container], false);
  docker(["volume", "rm", volume], false);
}
