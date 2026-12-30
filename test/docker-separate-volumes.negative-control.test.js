"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs/promises");
const crypto = require("node:crypto");

const DOCKER_IMAGE = "node:22-alpine";
const dockerAvailable = spawnSync("docker", ["info"], { encoding: "utf8", timeout: 10000 }).status === 0;

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "0.0.0.0", () => resolve(server.address().port));
  });
}

function docker(args, options = {}) {
  const result = spawnSync("docker", args, {
    encoding: "utf8",
    timeout: options.timeout || 30000,
    ...options
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error("docker " + args.join(" ") + " failed: " + (result.stderr || result.stdout).trim());
  }
  return result.stdout.trim();
}

function startMockProvider() {
  let countRequests = 0;
  let generated = 0;
  let releaseCountTokens;
  const countBarrier = new Promise(resolve => { releaseCountTokens = resolve; });
  const heldCountResponses = [];
  const server = http.createServer(async (req, res) => {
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
      return res.end(JSON.stringify({
        candidates: [{ content: { parts: [{ text: "Mock odgovor iz odvojenih volumena" }] } }]
      }));
    }
    res.writeHead(404).end();
  });
  return {
    server,
    get countRequests() { return countRequests; },
    get generated() { return generated; },
    countBarrier,
    releaseCountTokens() {
      while (heldCountResponses.length) {
        heldCountResponses.shift().end(JSON.stringify({ totalTokens: 10 }));
      }
    }
  };
}

async function waitForHealth(base, containerName) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const response = await fetch(base + "/health");
      if (response.ok) return;
    } catch {}
    const state = spawnSync("docker", ["inspect", "-f", "{{.State.Running}}", containerName], { encoding: "utf8" });
    if (state.status === 0 && state.stdout.trim() !== "true") {
      throw new Error("Container exited before becoming ready: " + containerName);
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error("Container did not become ready: " + containerName);
}

async function chat(base) {
  return fetch(base + "/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "Provjera odvojenih budžetnih volumena", history: [] })
  });
}

test("negative control: separate Docker volumes do not share a budget lock or ledger", {
  skip: !dockerAvailable && "Docker is unavailable; this integration test runs in Docker-enabled CI."
}, async t => {
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  const names = ["gnijezdo-iso-a-" + suffix, "gnijezdo-iso-b-" + suffix];
  const dirs = await Promise.all([
    fs.mkdtemp(path.join(os.tmpdir(), "etome-volume-a-")),
    fs.mkdtemp(path.join(os.tmpdir(), "etome-volume-b-"))
  ]);
  assert.notEqual(dirs[0], dirs[1], "the containers must use distinct host directories");

  const provider = startMockProvider();
  const providerPort = await listen(provider.server);
  const repoPath = process.cwd();

  t.after(async () => {
    provider.releaseCountTokens();
    for (const name of names) {
      spawnSync("docker", ["rm", "-f", name], { encoding: "utf8", timeout: 15000 });
    }
    await new Promise(resolve => provider.server.close(resolve));
    await Promise.all(dirs.map(dir => fs.rm(dir, { recursive: true, force: true })));
  });

  for (let index = 0; index < names.length; index++) {
    docker([
      "run", "-d", "--name", names[index],
      "-p", "127.0.0.1::3000",
      "--add-host=host.docker.internal:host-gateway",
      "-v", repoPath + ":/app:ro",
      "-v", dirs[index] + ":/data",
      "-w", "/app",
      "-e", "PORT=3000",
      "-e", "AI_ENABLED=true",
      "-e", "GEMINI_API_KEY=docker-test-only-key",
      "-e", "BUDGET_FILE=/data/ledger.json",
      "-e", "GEMINI_API_BASE_URL=http://host.docker.internal:" + providerPort,
      "-e", "AI_MAX_DAILY_REQUESTS=1",
      "-e", "AI_MAX_MONTHLY_REQUESTS=1",
      DOCKER_IMAGE, "node", "server.js"
    ]);
  }

  const bases = names.map(name => {
    const mapped = docker(["port", name, "3000/tcp"]).split("\n")[0].trim();
    const match = mapped.match(/:(\d+)$/);
    assert.ok(match, "Docker must publish a host port for " + name);
    return "http://127.0.0.1:" + match[1];
  });

  await Promise.all(names.map((name, index) => waitForHealth(bases[index], name)));

  const requests = bases.map(base => chat(base));
  let barrierTimer;
  try {
    await Promise.race([
      provider.countBarrier,
      new Promise((_, reject) => {
        barrierTimer = setTimeout(() => reject(new Error("Both isolated containers did not reach the synchronized provider preflight")), 15000);
      })
    ]);
  } finally {
    clearTimeout(barrierTimer);
  }

  assert.equal(provider.countRequests, 2, "both containers must reach countTokens before either reservation proceeds");
  provider.releaseCountTokens();

  const responses = await Promise.all(requests);
  assert.deepEqual(
    responses.map(response => response.status).sort((a, b) => a - b),
    [200, 200],
    "each isolated ledger has its own final slot, so both reservations are accepted"
  );
  assert.equal(provider.generated, 2, "both accepted reservations may call the mock generateContent endpoint");

  for (const dir of dirs) {
    const state = JSON.parse(await fs.readFile(path.join(dir, "ledger.json"), "utf8"));
    assert.equal(state.dayRequests, 1, "each isolated ledger must record one daily reservation");
    assert.equal(state.monthRequests, 1, "each isolated ledger must record one monthly reservation");
    await fs.access(path.join(dir, "ledger.json.lock")).then(
      () => assert.fail("the per-volume lock directory should be released"),
      error => assert.equal(error.code, "ENOENT")
    );
  }
});
