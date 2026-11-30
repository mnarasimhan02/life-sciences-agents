import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import vm from "node:vm";
import { plainText, displayValue, sourceSections, reviewError, traceSummary } from "../public/presentation.js";

// Synthetic presentation inputs only; these are not clinical evidence or expert labels.
const client = await readFile(new URL("../public/v5.js", import.meta.url), "utf8");
const page = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
function clientFunction(name: string, next: string): string {
  const start = client.indexOf(`function ${name}(`);
  const end = client.indexOf(`\nfunction ${next}(`, start);
  assert.ok(start >= 0 && end > start, "Client evaluation harness needs updating");
  return client.slice(start, end);
}
const cases: Array<{ id: string; kind: "behavior" | "source-contract"; check: () => void }> = [
  { id: "completed-review-has-no-active-spinner", kind: "behavior", check() {
    const target = { innerHTML: "" };
    const stages = client.match(/const STAGES = (\[[^;]+\]);/)?.[1];
    assert.ok(stages);
    const context = vm.createContext({ $: () => target });
    vm.runInContext(`const STAGES = ${stages};\n${clientFunction("setStage", "renderFields")}\nsetStage(STAGES.length);`, context);
    assert.equal((target.innerHTML.match(/stage-item done/g) ?? []).length, 5);
    assert.doesNotMatch(target.innerHTML, /stage-item active/);
    assert.match(target.innerHTML, /✓<\/span>Review ready/);
    assert.match(client, /setStage\(complete \? STAGES.length : 3\)/);
  } },
  { id: "finished-progress-removes-running-state", kind: "behavior", check() {
    for (const complete of [true, false]) {
      const classes = new Set(["is-running"]);
      const nodes = new Map<string, { textContent: string }>();
      const panel = { classList: { remove: (s: string) => classes.delete(s), add: (s: string) => classes.add(s) }, open: false,
        querySelector: (s: string) => { if (!nodes.has(s)) nodes.set(s, { textContent: "" }); return nodes.get(s); } };
      const context = vm.createContext({ thinkingPanel: panel, startedAt: 0, performance: { now: () => 1000 }, setThinkingStatus() {}, syncActivity() {} });
      vm.runInContext(`${clientFunction("finishThinking", "addTimeline")}\nfinishThinking(${complete}, "Search interrupted");`, context);
      assert.ok(!classes.has("is-running"));
      assert.ok(classes.has(complete ? "is-complete" : "is-stopped"));
      assert.equal(nodes.get(".thinking-title")?.textContent, complete ? "Review complete" : "Review stopped");
    }
  } },
  { id: "evidence-is-readable-with-audit-input-unchanged", kind: "behavior", check() {
    const source = { type: "Registry" as const, fields: [
      { path: "protocolSection.designModule.phases", value: ["PHASE2"], passage: '["PHASE2"]' },
      { path: "protocolSection.eligibilityModule.eligibilityCriteria", value: "<p>Age &ge;18; Hb &lt;9</p>", passage: "<p>Age &ge;18; Hb &lt;9</p>" }
    ] };
    const before = JSON.stringify(source);
    const sections = sourceSections(source);
    assert.equal(sections[0]?.text, "Phase 2");
    assert.equal(sections[1]?.text, "Age ≥18; Hb <9");
    assert.doesNotMatch(JSON.stringify(sections), /protocolSection|eligibilityModule|<p>|PHASE2/);
    assert.equal(JSON.stringify(source), before);
  } },
  { id: "missing-is-distinct-from-zero-and-false", kind: "behavior", check() {
    assert.equal(displayValue(null), "Not reported");
    assert.equal(displayValue(0), "0");
    assert.equal(displayValue(false), "No");
  } },
  { id: "clinical-operators-and-negation-survive-cleanup", kind: "behavior", check() {
    assert.equal(plainText("<p>Exclude Hb &lt;9; age &ge;18; no prior therapy</p>"), "Exclude Hb <9; age ≥18; no prior therapy");
  } },
  { id: "source-failures-do-not-expose-service-details", kind: "behavior", check() {
    const update = traceSummary({ sequence: 1, timestamp: "2026-01-01T00:00:00Z", type: "tool-failed", tool: "pubmed-endpoint-search", message: "HTTP 429 internal API error" });
    assert.match(update.message, /PubMed could not be searched/);
    assert.doesNotMatch(JSON.stringify(update), /429|HTTP|API|pubmed-endpoint-search/);
    assert.doesNotMatch(reviewError("401 OPENAI_API_KEY sk-synthetic-secret"), /401|OPENAI_API_KEY|sk-/);
  } },
  { id: "literature-progress-counts-publications", kind: "behavior", check() {
    const update = traceSummary({ sequence: 1, timestamp: "2026-01-01T00:00:00Z", type: "tool-completed", tool: "pubmed-endpoint-search", message: "", data: { trialCount: 0, literatureCount: 4 } });
    assert.match(update.message, /4 record/);
  } },
  { id: "question-confirmation-precedes-search-call", kind: "source-contract", check() {
    assert.match(client, /await confirmReviewScope\(\);[\s\S]*?await runResearch\(conceptFromFields\(\)\)/);
  } },
  { id: "summary-and-answers-precede-design-detail", kind: "source-contract", check() {
    const ids = ["rv-bottom", "rv-answers", "rv-checks"].map(id => page.indexOf(`id="${id}"`));
    assert.ok(ids.every(i => i >= 0));
    assert.ok(ids[0]! < ids[1]! && ids[1]! < ids[2]!);
  } }
];
const results = cases.map(({ id, kind, check }) => {
  try { check(); return { id, kind, passed: true, error: null }; }
  catch (error) { return { id, kind, passed: false, error: error instanceof Error ? error.message : String(error) }; }
});
const hash = createHash("sha256");
for (const path of ["public/v5.js", "public/index.html", "public/presentation.js", "evals/reviewer-experience.ts"]) {
  hash.update(path).update(await readFile(new URL(`../${path}`, import.meta.url)));
}
const report = { schemaVersion: 1, suite: "reviewer-experience-v1", clinicalValidation: false, browserE2E: false,
  runAt: new Date().toISOString(), node: process.version, commit: process.env.GITHUB_SHA ?? null,
  sourceSha256: hash.digest("hex"), casesAttempted: results.length, casesPassed: results.filter(r => r.passed).length, results };
if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
if (report.casesPassed !== report.casesAttempted) process.exitCode = 1;
