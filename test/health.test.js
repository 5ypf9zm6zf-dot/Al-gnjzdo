"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs/promises");

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", resolve).once("error", reject));
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

test("repeated /health calls are read-only and preserve the legacy budgetReady alias", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "etome-budget-"));
  const port = await freePort();
  const ledger = path.join(dir, "ai-usage.json");
  const child = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), AI_ENABLED: "false", GEMINI_API_KEY: "", BUDGET_FILE: ledger },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let logs = "";
  child.stdout.on("data", chunk => logs += chunk);
  child.stderr.on("data", chunk => logs += chunk);
  t.after(async () => {
    child.kill("SIGTERM");
    await new Promise(resolve => child.once("exit", resolve));
    await fs.rm(dir, { recursive: true, force: true });
  });

  let response;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (child.exitCode !== null) assert.fail("server exited early: " + logs);
    try { response = await fetch("http://127.0.0.1:" + port + "/health"); break; }
    catch { await new Promise(resolve => setTimeout(resolve, 100)); }
  }
  assert.ok(response, "server did not become ready");
  assert.equal(response.status, 200);
  const first = await response.json();
  assert.equal(first.ok, true);
  assert.equal(first.mode, "offline");
  assert.equal(first.budgetReady, first.budgetDirectoryPresent);

  for (let i = 0; i < 99; i++) {
    const next = await fetch("http://127.0.0.1:" + port + "/health");
    assert.equal(next.status, 200);
    const body = await next.json();
    assert.equal(body.budgetReady, first.budgetReady);
    assert.equal(body.budgetDirectoryPresent, first.budgetDirectoryPresent);
  }
  await assert.rejects(fs.access(ledger), { code: "ENOENT" });
  assert.equal((await fs.readdir(dir)).length, 0);
});
