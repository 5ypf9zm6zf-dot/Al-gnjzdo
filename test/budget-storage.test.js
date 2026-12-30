const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { getBudgetStorageStatus } = require("../budget-storage");

async function temporaryDirectory() {
  return fs.mkdtemp(path.join(os.tmpdir(), "gnijezdo-budget-"));
}

test("1. existing directory is reported present", async () => {
  const dir = await temporaryDirectory();
  try { assert.equal((await getBudgetStorageStatus(dir)).budgetDirectoryPresent, true); }
  finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test("2. legacy budgetReady remains an alias for directory presence", async () => {
  const dir = await temporaryDirectory();
  try {
    const status = await getBudgetStorageStatus(dir);
    assert.equal(status.budgetReady, status.budgetDirectoryPresent);
    assert.equal(status.budgetReady, true);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test("3. writable directory passes a real write probe", async () => {
  const dir = await temporaryDirectory();
  try { assert.equal((await getBudgetStorageStatus(dir)).budgetWritable, true); }
  finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test("4. successful write probe removes its temporary file", async () => {
  const dir = await temporaryDirectory();
  try {
    await getBudgetStorageStatus(dir);
    assert.deepEqual(await fs.readdir(dir), []);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test("5. missing directory is reported absent", async () => {
  const dir = path.join(os.tmpdir(), `missing-${process.pid}-${Date.now()}`);
  const status = await getBudgetStorageStatus(dir);
  assert.equal(status.budgetDirectoryPresent, false);
  assert.equal(status.budgetReady, false);
});

test("6. missing directory cannot be writable", async () => {
  const dir = path.join(os.tmpdir(), `missing-${process.pid}-${Date.now()}`);
  assert.equal((await getBudgetStorageStatus(dir)).budgetWritable, false);
});

test("7. a regular file is not accepted as a directory", async () => {
  const dir = await temporaryDirectory();
  const file = path.join(dir, "not-a-directory");
  try {
    await fs.writeFile(file, "x");
    const status = await getBudgetStorageStatus(file);
    assert.equal(status.budgetDirectoryPresent, false);
    assert.equal(status.budgetWritable, false);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test("8. write permission failure fails closed", async () => {
  const dir = await temporaryDirectory();
  const io = { ...fs, stat: fs.stat, open: async () => { const e = new Error("denied"); e.code = "EACCES"; throw e; }, unlink: fs.unlink };
  try {
    const status = await getBudgetStorageStatus(dir, io);
    assert.equal(status.budgetDirectoryPresent, true);
    assert.equal(status.budgetWritable, false);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test("9. failed write probe attempts cleanup", async () => {
  const dir = await temporaryDirectory();
  let cleanupAttempted = false;
  const io = { ...fs, stat: fs.stat, open: async () => ({ writeFile: async () => {}, close: async () => {} }), rename: async () => { throw new Error("rename failed"); }, unlink: async () => { cleanupAttempted = true; } };
  try {
    const status = await getBudgetStorageStatus(dir, io);
    assert.equal(status.budgetWritable, false);
    assert.equal(cleanupAttempted, true);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test("10. probe uses exclusive create to avoid overwriting data", async () => {
  const dir = await temporaryDirectory();
  let flags;
  const io = { ...fs, stat: fs.stat, open: async (_file, mode) => { flags = mode; return { writeFile: async () => {}, close: async () => {} }; }, rename: async () => {}, unlink: async () => {} };
  try { await getBudgetStorageStatus(dir, io); assert.equal(flags, "wx"); }
  finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test("11. probe file is created with owner-only permissions", async () => {
  const dir = await temporaryDirectory();
  let mode;
  const io = { ...fs, stat: fs.stat, open: async (_file, _flags, permissions) => { mode = permissions; return { writeFile: async () => {}, close: async () => {} }; }, rename: async () => {}, unlink: async () => {} };
  try { await getBudgetStorageStatus(dir, io); assert.equal(mode, 0o600); }
  finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test("12. stat errors fail closed without attempting a write", async () => {
  let openAttempted = false;
  const io = { stat: async () => { throw new Error("stat failed"); }, open: async () => { openAttempted = true; }, unlink: async () => {} };
  const status = await getBudgetStorageStatus("/not-used", io);
  assert.equal(status.budgetDirectoryPresent, false);
  assert.equal(status.budgetReady, false);
  assert.equal(status.budgetWritable, false);
  assert.equal(openAttempted, false);
});
