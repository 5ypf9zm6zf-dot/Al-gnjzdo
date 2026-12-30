"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs/promises");

async function listen(server) {
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", resolve).once("error", reject));
  return server.address().port;
}
async function freePort() {
  const server = net.createServer();
  const port = await listen(server);
  await new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
  return port;
}
function mockProvider() {
  let generated = 0;
  const server = http.createServer(async (req, res) => {
    for await (const _ of req) {}
    res.setHeader("content-type", "application/json");
    if (req.url.endsWith(":countTokens")) return res.end(JSON.stringify({ totalTokens: 10 }));
    if (req.url.endsWith(":generateContent")) {
      generated++;
      return res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Mock odgovor" }] } }] }));
    }
    res.writeHead(404).end();
  });
  return { server, getGenerated: () => generated };
}
async function startApp({ ledger, providerUrl, maxDailyRequests, maxMonthlyRequests }) {
  const port = await freePort();
  const child = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), AI_ENABLED: "true", GEMINI_API_KEY: "test-only-key", BUDGET_FILE: ledger, GEMINI_API_BASE_URL: providerUrl, AI_MAX_DAILY_REQUESTS: maxDailyRequests === undefined ? process.env.AI_MAX_DAILY_REQUESTS : String(maxDailyRequests), AI_MAX_MONTHLY_REQUESTS: maxMonthlyRequests === undefined ? process.env.AI_MAX_MONTHLY_REQUESTS : String(maxMonthlyRequests) },
    stdio: "ignore"
  });
  const base = "http://127.0.0.1:" + port;
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error("AI Gnijezdo exited before becoming ready");
    try { const r = await fetch(base + "/health"); if (r.ok) { ready = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.ok(ready, "AI Gnijezdo did not become ready");
  return { child, base };
}
async function stopApp(child) {
  if (child.exitCode !== null) return;
  await new Promise(resolve => { child.once("exit", resolve); child.kill("SIGTERM"); });
}
async function chat(base) {
  return fetch(base + "/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "Test", history: [] })
  });
}
async function withProvider(t) {
  const provider = mockProvider();
  const port = await listen(provider.server);
  t.after(() => new Promise(resolve => provider.server.close(resolve)));
  return { provider, url: "http://127.0.0.1:" + port };
}

test("corrupt ledger blocks AI generation", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "etome-corrupt-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const ledger = path.join(dir, "ledger.json");
  await fs.writeFile(ledger, "{not-json", "utf8");
  const { provider, url } = await withProvider(t);
  const app = await startApp({ ledger, providerUrl: url });
  t.after(() => stopApp(app.child));
  const response = await chat(app.base);
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /unreadable/i);
  assert.equal(provider.getGenerated(), 0, "generateContent must not be called");
});

test("ledger write failure blocks AI generation", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "etome-write-fail-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const ledger = path.join(dir, "ledger.json");
  const { provider, url } = await withProvider(t);
  const app = await startApp({ ledger, providerUrl: url });
  t.after(() => stopApp(app.child));
  // Force the atomic temp-file write to fail without relying on OS permissions.
  await fs.mkdir(ledger + "." + app.child.pid + ".tmp");
  const response = await chat(app.base);
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /save budget reservation/i);
  assert.equal(provider.getGenerated(), 0, "generateContent must not be called");
});

test("budget reservations persist across server restarts", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "etome-persist-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const ledger = path.join(dir, "ledger.json");
  const { provider, url } = await withProvider(t);
  let app = await startApp({ ledger, providerUrl: url });
  t.after(() => app && stopApp(app.child));
  let response = await chat(app.base);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).reply, "Mock odgovor");
  await stopApp(app.child);
  app = await startApp({ ledger, providerUrl: url });
  response = await chat(app.base);
  assert.equal(response.status, 200);
  const state = JSON.parse(await fs.readFile(ledger, "utf8"));
  assert.equal(state.monthRequests, 2);
  assert.equal(state.dayRequests, 2);
  assert.equal(provider.getGenerated(), 2);
});

test("parallel requests cannot exceed daily and monthly reservation limits", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "etome-parallel-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const ledger = path.join(dir, "ledger.json");
  const { provider, url } = await withProvider(t);
  const app = await startApp({ ledger, providerUrl: url, maxDailyRequests: 2, maxMonthlyRequests: 2 });
  t.after(() => stopApp(app.child));

  const responses = await Promise.all([chat(app.base), chat(app.base), chat(app.base)]);
  const statuses = responses.map(response => response.status).sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 200, 429]);

  const state = JSON.parse(await fs.readFile(ledger, "utf8"));
  assert.equal(state.monthRequests, 2);
  assert.equal(state.dayRequests, 2);
  assert.equal(provider.getGenerated(), 2, "only reserved requests may reach generateContent");
});
