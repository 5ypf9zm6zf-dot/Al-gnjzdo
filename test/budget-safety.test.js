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
  const heldResponses = [];
  const generatedWaiters = [];
  const server = http.createServer(async (req, res) => {
    for await (const _ of req) {}
    res.setHeader("content-type", "application/json");
    if (req.url.endsWith(":countTokens")) return res.end(JSON.stringify({ totalTokens: 10 }));
    if (req.url.endsWith(":generateContent")) {
      generated++;
      while (generatedWaiters.length && generatedWaiters[0].count <= generated) {
        generatedWaiters.shift().resolve();
      }
      heldResponses.push(res);
      return;
    }
    res.writeHead(404).end();
  });
  return {
    server,
    getGenerated: () => generated,
    waitForGenerated: count => generated >= count
      ? Promise.resolve()
      : new Promise(resolve => generatedWaiters.push({ count, resolve })),
    release: () => {
      while (heldResponses.length) {
        const res = heldResponses.shift();
        res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Mock odgovor" }] } }] }));
      }
    }
  };
}
async function startApp({ ledger, providerUrl, maxDailyRequests, maxMonthlyRequests }) {
  const port = await freePort();
  const child = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), NODE_ENV: process.env.NODE_ENV, AI_ENABLED: "true", GEMINI_API_KEY: "test-only-key", BUDGET_FILE: ledger, GEMINI_API_BASE_URL: providerUrl, AI_MAX_DAILY_REQUESTS: maxDailyRequests === undefined ? process.env.AI_MAX_DAILY_REQUESTS : String(maxDailyRequests), AI_MAX_MONTHLY_REQUESTS: maxMonthlyRequests === undefined ? process.env.AI_MAX_MONTHLY_REQUESTS : String(maxMonthlyRequests), ...(process.env.BUDGET_TEST_READ_BARRIER_DIR ? { BUDGET_TEST_READ_BARRIER_DIR: process.env.BUDGET_TEST_READ_BARRIER_DIR } : {}) },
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
  let responsePromise = chat(app.base);
  await provider.waitForGenerated(1);
  provider.release();
  let response = await responsePromise;
  assert.equal(response.status, 200);
  assert.equal((await response.json()).reply, "Mock odgovor");
  await stopApp(app.child);
  app = await startApp({ ledger, providerUrl: url });
  responsePromise = chat(app.base);
  await provider.waitForGenerated(2);
  provider.release();
  response = await responsePromise;
  assert.equal(response.status, 200);
  const state = JSON.parse(await fs.readFile(ledger, "utf8"));
  assert.equal(state.monthRequests, 2);
  assert.equal(state.dayRequests, 2);
  assert.equal(provider.getGenerated(), 2);
});

test("third parallel request is rejected while the first two provider calls remain held", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "etome-parallel-barrier-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const ledger = path.join(dir, "ledger.json");
  const { provider, url } = await withProvider(t);
  t.after(() => provider.release());
  const app = await startApp({ ledger, providerUrl: url, maxDailyRequests: 2, maxMonthlyRequests: 2 });
  t.after(() => stopApp(app.child));

  const first = chat(app.base);
  const second = chat(app.base);
  const third = chat(app.base);

  try {
    await provider.waitForGenerated(2);
    assert.equal(provider.getGenerated(), 2, "exactly two generateContent calls must be held");

    const rejected = await third;
    assert.equal(rejected.status, 429, "third request must be rejected before either held provider call is released");
    assert.equal(provider.getGenerated(), 2, "rejected request must not reach generateContent");

    const stateWhileHeld = JSON.parse(await fs.readFile(ledger, "utf8"));
    assert.equal(stateWhileHeld.monthRequests, 2);
    assert.equal(stateWhileHeld.dayRequests, 2);

    provider.release();
    const accepted = await Promise.all([first, second]);
    assert.deepEqual(accepted.map(response => response.status).sort((a, b) => a - b), [200, 200]);

    const finalState = JSON.parse(await fs.readFile(ledger, "utf8"));
    assert.equal(finalState.monthRequests, 2);
    assert.equal(finalState.dayRequests, 2);
    assert.equal(provider.getGenerated(), 2);
  } finally {
    provider.release();
  }
});


test("diagnostic: two processes both read the final slot before either writes (current race)", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "etome-multiprocess-budget-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const ledger = path.join(dir, "shared-ledger.json");
  const readBarrierDir = path.join(dir, "read-barrier");
  process.env.NODE_ENV = "test";
  process.env.BUDGET_TEST_READ_BARRIER_DIR = readBarrierDir;
  t.after(() => { delete process.env.BUDGET_TEST_READ_BARRIER_DIR; });

  let countRequests = 0;
  let releaseCountTokens;
  const countBarrier = new Promise(resolve => { releaseCountTokens = resolve; });
  const heldCountResponses = [];
  let generated = 0;
  const provider = http.createServer(async (req, res) => {
    for await (const _ of req) {}
    res.setHeader("content-type", "application/json");
    if (req.url.endsWith(":countTokens")) {
      heldCountResponses.push(res);
      countRequests++;
      if (countRequests === 2) releaseCountTokens();
      return;
    }
    if (req.url.endsWith(":generateContent")) {
      generated++;
      return res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Mock odgovor" }] } }] }));
    }
    res.writeHead(404).end();
  });
  const providerPort = await listen(provider);
  t.after(() => new Promise(resolve => provider.close(resolve)));
  const providerUrl = "http://127.0.0.1:" + providerPort;

  const firstApp = await startApp({ ledger, providerUrl, maxDailyRequests: 1, maxMonthlyRequests: 1 });
  const secondApp = await startApp({ ledger, providerUrl, maxDailyRequests: 1, maxMonthlyRequests: 1 });
  t.after(() => stopApp(firstApp.child));
  t.after(() => stopApp(secondApp.child));

  const firstRequest = chat(firstApp.base);
  const secondRequest = chat(secondApp.base);
  await countBarrier;
  assert.equal(countRequests, 2, "both independent processes must reach the synchronized preflight barrier");

  for (const response of heldCountResponses) {
    response.end(JSON.stringify({ totalTokens: 10 }));
  }

  const responses = await Promise.all([firstRequest, secondRequest]);
  assert.deepEqual(
    responses.map(response => response.status).sort((a, b) => a - b),
    [200, 200],
    "diagnostic: both processes reserve after reading the same initial state"
  );
  assert.equal(generated, 2, "diagnostic: both processes reach generation after the race");

  const state = JSON.parse(await fs.readFile(ledger, "utf8"));
  assert.equal(state.dayRequests, 1, "lost update: both reservations overwrite the same counter");
  assert.equal(state.monthRequests, 1, "lost update: both reservations overwrite the same counter");
  assert.notEqual(firstApp.child.pid, secondApp.child.pid, "the race must involve distinct OS processes");
});
