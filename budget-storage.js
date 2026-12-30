const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

/**
 * Reports directory presence separately from an actual write probe.
 * budgetReady is retained as a compatibility alias for directory presence.
 */
async function getBudgetStorageStatus(directory, io = fs) {
  let budgetDirectoryPresent = false;
  try {
    budgetDirectoryPresent = (await io.stat(directory)).isDirectory();
  } catch {
    budgetDirectoryPresent = false;
  }

  let budgetWritable = false;
  let probePath;
  if (budgetDirectoryPresent) {
    try {
      probePath = path.join(directory, `.ai-budget-write-check-${process.pid}-${randomUUID()}`);
      const handle = await io.open(probePath, "wx", 0o600);
      await handle.close();
      await io.unlink(probePath);
      budgetWritable = true;
    } catch {
      if (probePath) {
        try { await io.unlink(probePath); } catch { /* fail closed */ }
      }
      budgetWritable = false;
    }
  }

  return {
    budgetDirectoryPresent,
    budgetReady: budgetDirectoryPresent,
    budgetWritable,
  };
}

module.exports = { getBudgetStorageStatus };
