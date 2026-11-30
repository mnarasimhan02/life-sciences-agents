import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { writeFile, readFile, readdir } from "node:fs/promises";
import { ProtocolDesignAgent } from "../src/agent.ts";
import { unresolvedPaths } from "../src/control.ts";
import { createState } from "../src/state.ts";
import type { AgentTool, ComparableTrial, DesignReview, StudyConcept } from "../src/types.ts";

// Synthetic engineering fixtures, never production evidence or clinical gold labels.
const concept: StudyConcept = { condition: "synthetic condition", intervention: "synthetic therapy", population: "synthetic population", endpointTimeFrame: "24 weeks", endpointAssessmentMethod: "synthetic assessment", phase: "Phase 2", primaryEndpoint: "overall survival", enrollmentTarget: 80, inclusionCriteria: ["synthetic criterion"] };
const trial = (i: number, endpoint = "overall survival"): ComparableTrial => ({ nctId: `NCT${String(i).padStart(8, "0")}`, title: `Synthetic fixture ${i}`, status: "COMPLETED", phase: ["PHASE2"], conditions: [concept.condition], interventions: [concept.intervention!], primaryOutcomes: [{ measure: endpoint, timeFrame: "24 weeks", description: concept.endpointAssessmentMethod! }], enrollment: 40 + i, allocation: null, masking: null, eligibilityCriteria: concept.population!, url: `https://clinicaltrials.gov/study/NCT${String(i).padStart(8, "0")}` });
const records = Array.from({ length: 20 }, (_, i) => trial(i + 1));
const literature: AgentTool = { name: "pubmed-endpoint-search", async execute() { return { tool: this.name, ok: true, query: "synthetic literature query", literature: [] }; } };
function registry(handler: (mode: string) => ComparableTrial[] | Promise<ComparableTrial[]>): AgentTool {
  return { name: "clinical-trials-search", async execute(_state, decision) {
    const mode = decision.tool === "clinical-trials-search" ? decision.mode : "focused";
    return { tool: this.name, ok: true, mode, query: `synthetic ${mode} query`, trials: await handler(mode) };
  } };
}
const agent = (tool: AgentTool, budget = {}) => new ProtocolDesignAgent({ tools: [tool, literature], budget });
const has = (r: DesignReview, text: RegExp) => assert.ok(r.evidenceGaps.some((gap) => text.test(gap)));
const cases: Array<{ id: string; test: () => Promise<void> }> = [
  { id: "focused-evidence-stops-broadening", async test() { const r = await agent(registry(() => records)).review(concept); assert.equal(r.status, "complete"); assert.equal(r.trace.filter((e) => e.type === "tool-started").length, 2); assert.deepEqual(r.unresolvedPaths, []); } },
  { id: "sparse-evidence-replans", async test() { const r = await agent(registry((mode) => mode === "focused" ? [trial(1)] : records)).review(concept); assert.equal(r.comparableTrials.length, 20); assert.ok(r.trace.some((e) => e.data?.mode === "broadened")); } },
  { id: "empty-evidence-abstains", async test() { const r = await agent(registry(() => [])).review(concept); assert.equal(r.endpointAssessment.precedentCount, 0); has(r, /No comparable/); assert.equal(r.operationalAssessment.comparableEnrollmentMedian, null); } },
  { id: "thrown-source-failure-recovers", async test() { const r = await agent(registry((mode) => { if (mode === "focused") throw new Error("injected outage"); return records; })).review(concept); assert.equal(r.status, "complete"); assert.equal(r.comparableTrials.length, 20); has(r, /injected outage/); } },
  { id: "contradictory-records-retained", async test() { const r = await agent(registry((mode) => mode === "focused" ? [trial(1)] : [{ ...trial(1), enrollment: 999 }, ...records.slice(1)])).review(concept); assert.equal(r.candidateTrials[0]?.enrollment, 41); assert.equal(r.comparatorAssessments[0]?.decision, "uncertain"); has(r, /Conflicting/); assert.equal(r.trace.find((e) => e.type === "evidence-conflict")?.data?.query, "synthetic broadened query"); } },
  { id: "unrelated-endpoint-not-supported", async test() { const r = await agent(registry(() => records.map((r) => ({ ...r, primaryOutcomes: [{ measure: "progression-free survival", timeFrame: "24 weeks", description: concept.endpointAssessmentMethod! }] })))).review(concept); assert.equal(r.endpointAssessment.precedentCount, 0); assert.deepEqual(r.designChecks.find((c) => c.choice === "Endpoint")?.sourceIds, []); } },
  { id: "complete-citations-and-provenance", async test() { const r = await agent(registry(() => records)).review(concept); assert.equal(r.evidenceLibrary.length, 20); for (const s of r.evidenceLibrary) { const e = r.trace.find((e) => e.sequence === s.retrievalAction); assert.equal(e?.type, "tool-completed"); assert.equal(s.query, e?.data?.query); assert.equal(s.retrievedAt, e?.timestamp); } assert.ok(r.designChecks.flatMap((c) => c.sourceIds).every((id) => r.evidenceLibrary.some((s) => s.id === id))); } },
  { id: "budget-limits-expose-unfinished-paths", async test() { const r = await agent(registry(() => [trial(1)]), { maxToolCalls: 1 }).review(concept); assert.equal(r.budget.toolCallsUsed, 1); assert.ok(r.unresolvedPaths.length > 0); has(r, /budget/); } },
  { id: "uncooperative-tool-deadline", async test() { const r = await agent(registry(() => new Promise(() => {})), { timeoutMs: 20 }).review(concept); assert.equal(r.status, "failed"); has(r, /timed out/); } },
  { id: "missing-endpoint-skips-literature", async test() { const { primaryEndpoint: _, ...input } = concept; const r = await agent(registry(() => records)).review(input); assert.equal(r.sourceCoverage.find((s) => s.source === "pubmed-endpoint-search")?.status, "not-run"); has(r, /No proposed primary endpoint/); } },
  { id: "invalid-input-and-budget-rejected", async test() { await assert.rejects(() => agent(registry(() => [])).review({ ...concept, enrollmentTarget: NaN })); await assert.rejects(() => agent(registry(() => []), { maxSteps: 0 }).review(concept)); } },
  { id: "premature-completion-gate", async test() { const pending = unresolvedPaths(createState(concept)); assert.ok(pending.includes("focused comparator search")); assert.ok(pending.includes("endpoint literature search")); } },
  { id: "no-unvalidated-operational-score", async test() { const r = await agent(registry(() => records)).review(concept); assert.equal(r.populationAssessment.complexity, "not-assessable"); assert.equal(r.designChecks.find((c) => c.choice === "Enrollment")?.verdict, "caution"); } },
];
const results = [];
for (const scenario of cases) {
  try { await scenario.test(); results.push({ id: scenario.id, passed: true, error: null }); }
  catch (error) { results.push({ id: scenario.id, passed: false, error: error instanceof Error ? error.message : String(error) }); }
}
const hash = createHash("sha256");
for (const name of (await readdir(new URL("../src/", import.meta.url), { recursive: true })).filter((name) => name.endsWith(".ts")).sort()) {
  hash.update(name).update(await readFile(new URL(`../src/${name}`, import.meta.url)));
}
hash.update(await readFile(new URL("./run.ts", import.meta.url)));
const report = { sourceSha256: hash.digest("hex"), schemaVersion: 1, suite: "synthetic-engineering-v1", clinicalValidation: false, runAt: new Date().toISOString(), node: process.version, casesAttempted: results.length, casesPassed: results.filter((r) => r.passed).length, results };
if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
if (report.casesPassed !== report.casesAttempted) process.exitCode = 1;
