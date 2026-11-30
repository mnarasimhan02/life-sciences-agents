import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { scenarios } from "./scenarios.ts";
const results = [];
for (const scenario of scenarios) {
  try {
    await scenario.check();
    results.push({ id: scenario.id, passed: true, error: null });
  } catch (error) {
    results.push({
      id: scenario.id,
      passed: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
const hash = createHash("sha256");
for (const directory of ["src", "evals", "public"]) {
  for (const file of (
    await readdir(new URL(`../${directory}/`, import.meta.url))
  )
    .filter((f) => /\.(ts|js|html|css)$/.test(f))
    .sort()) {
    hash
      .update(`${directory}/${file}`)
      .update(
        await readFile(new URL(`../${directory}/${file}`, import.meta.url)),
      );
  }
}
const report = {
  schemaVersion: 1,
  suite: "registry-change-engineering-v1",
  clinicalValidation: false,
  fixtureType: "synthetic",
  runAt: new Date().toISOString(),
  node: process.version,
  commit: process.env.GITHUB_SHA ?? null,
  sourceSha256: hash.digest("hex"),
  casesAttempted: results.length,
  casesPassed: results.filter((r) => r.passed).length,
  results,
};
if (process.argv[2])
  await writeFile(process.argv[2], JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
if (report.casesPassed !== report.casesAttempted) process.exitCode = 1;
