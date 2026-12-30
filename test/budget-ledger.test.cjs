const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { spawn } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const ledger = "/data/ai-usage.json";
let child;
let baseUrl;

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function startServer(extra = {}) {
  const port = await freePort();
  child = spawn(process.execPath, ["--require", path.join(__dirname, "mock-fetch.cjs"), "server.js"], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      AI_ENABLED: "true",
      GEMINI_API_KEY: "test-key-not-real",
      AI_MAX_DAILY_REQUESTS: "30",
      AI_MAX_MONTHLY_REQUESTS: "800",
      ...extra,
    },
    stdio: "ignore",
  });
  baseUrl = "http://127.0.0.1:" + port;
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error("Server exited before becoming ready.");
    try {
      const response = await fetch(baseUrl + "/health");
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("Server did not become ready.");
}

async function stopServer() {
  if (child && child.exitCode === null) {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.once("exit", resolve));
  }
  child = undefined;
}

async function cleanLedger() {
  await fs.rm(ledger, { force: true, recursive: true });
}

async function post(message = "test") {
  return fetch(baseUrl + "/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message }),
  });
}

test.before(async () => {
  if (process.env.GITHUB_ACTIONS !== "true") {
    throw new Error("These integration tests must run only in an isolated GitHub Actions runner.");
  }
  await fs.mkdir("/data", { recursive: true });
});

test.beforeEach(async () => {
  await stopServer();
  await cleanLedger();
});

test.after(async () => {
  await stopServer();
  await cleanLedger();
});

test("health exposes directory presence, not the old misleading budgetReady field", async () => {
  await startServer();
  const response = await fetch(baseUrl + "/health");
  const health = await response.json();
  assert.equal(response.status, 200);
  assert.equal(health.budgetDirectoryPresent, true);
  assert.equal(Object.hasOwn(health, "budgetReady"), false);
});

test("first allowed generation reads and creates a valid ledger before generation", async () => {
  await startServer();
  const response = await post();
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.mode, "gemini");
  const state = JSON.parse(await fs.readFile(ledger, "utf8"));
  assert.equal(state.monthRequests, 1);
  assert.equal(state.dayRequests, 1);
  assert.ok(state.monthReservedUsd > 0);
});

test("invalid ledger fails closed and never reaches generation", async () => {
  await fs.mkdir("/data", { recursive: true });
  await fs.writeFile(ledger, "{ definitely-not-json", "utf8");
  await startServer();
  const response = await post();
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.match(body.error, /ledger is unreadable/i);
});

test("valid JSON with invalid counters fails closed", async () => {
  await fs.mkdir("/data", { recursive: true });
  await fs.writeFile(ledger, JSON.stringify({ monthRequests: "many", monthReservedUsd: 0, dayRequests: 0 }));
  await startServer();
  const response = await post();
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.match(body.error, /ledger is invalid/i);
});

test("a ledger path that cannot be read fails closed", async () => {
  await fs.mkdir("/data", { recursive: true });
  await fs.mkdir(ledger, { recursive: true });
  await startServer();
  const response = await post();
  assert.equal(response.status, 503);
});

test("daily request ceiling is enforced under concurrent requests", async () => {
  await startServer({ AI_MAX_DAILY_REQUESTS: "1" });
  const responses = await Promise.all([post("first"), post("second")]);
  const statuses = responses.map((r) => r.status).sort();
  assert.deepEqual(statuses, [200, 429]);
  const state = JSON.parse(await fs.readFile(ledger, "utf8"));
  assert.equal(state.dayRequests, 1);
  assert.equal(state.monthRequests, 1);
});

test("offline mode does not contact the provider or create a ledger", async () => {
  await startServer({ AI_ENABLED: "false", GEMINI_API_KEY: "" });
  const health = await (await fetch(baseUrl + "/health")).json();
  const response = await post("bok");
  const body = await response.json();
  assert.equal(health.mode, "offline");
  assert.equal(health.aiAvailable, false);
  assert.equal(response.status, 200);
  assert.equal(body.mode, "offline");
  await assert.rejects(fs.access(ledger));
});

test("malformed request is rejected without touching the ledger", async () => {
  await startServer();
  const response = await fetch(baseUrl + "/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: 123 }),
  });
  assert.equal(response.status, 400);
  await assert.rejects(fs.access(ledger));
});
