import { record } from "../src/registry.ts";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import {
  validateBundle,
  pagePayload,
  type CaptureBundle,
} from "../src/browser-capture.ts";
import { reviewQueue } from "../public/review-queue.js";
import type { Report } from "../src/types.ts";
const base =
  process.env.REGISTRY_BASE_URL ??
  "https://registry-change-review-agent.vercel.app";
async function post(path: string, body: unknown) {
  const response = await fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  assert.equal(response.status, 200);
  return response;
}
async function compare(goal: string) {
  const events = (await (await post("/api/review/stream", { goal })).text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const report = events.reverse().find((event) => event.type === "result")
    ?.report as Report | undefined;
  assert.ok(report);
  assert.equal(report.status, "complete");
  assert.equal(report.runtime, "deterministic");
  return report;
}
const newest = await compare("NCT02142738");
assert.equal(
  newest.sources.find((s) => s.id === newest.comparison!.beforeId)!.version,
  47,
);
assert.equal(
  newest.sources.find((s) => s.id === newest.comparison!.afterId)!.version,
  48,
);
const broad = await compare("NCT02142738 first to latest");
const enrollment = reviewQueue(broad).filter((row) => row.id === "enrollment");
assert.equal(enrollment.length, 1);
const result = await (
  await post("/api/investigate", {
    nctId: "NCT02142738",
    term: "Month 6",
    throughVersion: 48,
  })
).json();
assert.equal(result.firstObservedVersion, 48);
assert.equal(result.firstAppearanceEstablished, false);
assert.equal(result.amendmentEstablished, false);
assert.equal(result.clinicalPrecedentEstablished, false);
const bundle = JSON.parse(
  await readFile(
    new URL("../evidence/history/NCT02142738.json", import.meta.url),
    "utf8",
  ),
) as CaptureBundle;
validateBundle(bundle);
for (const observation of result.observations) {
  const page = bundle.pages.find(
    (page) => pagePayload(page).studyVersion === observation.version,
  );
  assert.ok(page);
  assert.equal(
    observation.sha256,
    createHash("sha256")
      .update(JSON.stringify(pagePayload(page)))
      .digest("hex"),
  );
  if (observation.excerpt) {
    const primary = record(
      pagePayload(page).study.protocolSection.outcomesModule,
    ).primaryOutcomes;
    const text =
      typeof primary === "string" ? primary : JSON.stringify(primary);
    assert.ok(text.includes(observation.excerpt));
  }
}
const report = {
  suite: "trial-precedent-endpoint-live-v1",
  runAt: new Date().toISOString(),
  baseUrl: base,
  clinicalValidation: false,
  passed: true,
  newestPair: {
    beforeVersion: 48,
    afterVersion: 49,
    reviewItems: reviewQueue(newest).length,
  },
  firstLatest: {
    enrollmentQueueItems: enrollment.length,
    enrollmentSummary: enrollment[0]!.summary,
  },
  investigation: result,
  limitations:
    "Engineering smoke check on one incomplete captured archive; does not validate clinical suitability, actual first registry appearance, or protocol amendment history.",
};
await writeFile(
  new URL("../evals/endpoint-live.json", import.meta.url),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(
  JSON.stringify({
    passed: true,
    reviewItems: report.newestPair.reviewItems,
    firstObservedVersion: result.firstObservedVersion,
    firstAppearanceEstablished: result.firstAppearanceEstablished,
    runtime: result.runtime,
  }),
);
