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
  let committedProbePath;
  if (budgetDirectoryPresent) {
    try {
      const probeId = `.ai-budget-write-check-${process.pid}-${randomUUID()}`;
      probePath = path.join(directory, `${probeId}.tmp`);
      committedProbePath = path.join(directory, `${probeId}.committed`);
      const handle = await io.open(probePath, "wx", 0o600);
      await handle.writeFile("budget-storage-write-probe");
      await handle.close();
      await io.rename(probePath, committedProbePath);
      await io.unlink(committedProbePath);
      budgetWritable = true;
    } catch {
      if (probePath) {
        try { await io.unlink(probePath); } catch { /* fail closed */ }
      }
      if (committedProbePath) {
        try { await io.unlink(committedProbePath); } catch { /* fail closed */ }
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
