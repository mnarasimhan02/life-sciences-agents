import assert from "node:assert/strict";
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { loadBenchmark } from "./dataset.ts";
import { ProtocolDesignAgent } from "../../src/agent.ts";
import { normalizeStudy } from "../../src/tools/clinical-trials.ts";
import type { AgentTool, StudyConcept } from "../../src/types.ts";
const { dataset, manifest, records } = await loadBenchmark();
const results = [];
const output = process.argv[2];
if (output)
    await mkdir(output, { recursive: true });
for (const item of dataset.cases) {
    try {
        const source = manifest.sources.find((source) => source.identifier === item.sourceIds[0])!;
        const original = normalizeStudy(records.get(source.identifier));
        assert.ok(original);
        const registry: AgentTool = { name: "clinical-trials-search", async execute(_state, decision) {
                const mode = decision.tool === "clinical-trials-search" ? decision.mode : "focused";
                const provenance = { retrievedAt: source.retrievedAt, url: source.url, snapshotSha256: source.sha256, mode: "snapshot-replay" as const };
                if (item.scenario === "outage")
                    return { tool: this.name, ok: false, mode, query: `benchmark replay: ${item.id}`, error: "Injected source outage (synthetic scenario)", sourceProvenance: provenance };
                const conflict = item.scenario === "conflict" && mode === "broadened";
                const trials = [{ ...original, ...(conflict ? { enrollment: (original.enrollment ?? 0) + 1 } : {}) }];
                return { tool: this.name, ok: true, mode, query: `benchmark replay: ${item.id}`, trials, sourceProvenance: { ...provenance, mode: conflict ? "synthetic-injection" : "snapshot-replay" } };
            } };
        const pubmed: AgentTool = { name: "pubmed-endpoint-search", async execute() { return { tool: this.name, ok: false, query: "not part of this frozen registry-only dataset", error: "Literature evidence is outside the scope of this registry-only benchmark." }; } };
        const review = await new ProtocolDesignAgent({ tools: [registry, pubmed] }).review(item.input as StudyConcept);
        assert.ok(review.findings.every((finding) => finding.verification.status !== "suppressed"));
        assert.equal(review.comparableTrials.length, review.comparatorAssessments.filter((assessment) => assessment.decision === "include").length);
        if (item.scenario === "phase")
            assert.equal(review.comparatorAssessments[0]?.decision, "exclude");
        if (["endpoint-name", "window", "method", "population", "setting", "condition", "conflict"].includes(item.scenario))
            assert.equal(review.comparatorAssessments[0]?.decision, "uncertain");
        if (item.scenario === "conflict")
            assert.ok(review.comparatorAssessments[0]?.contradictoryEvidence.length);
        if (item.scenario === "outage") {
            assert.equal(review.candidateTrials.length, 0);
            assert.ok(review.evidenceGaps.some((gap) => gap.includes("Injected source outage")));
        }
        if (output)
            await writeFile(join(output, `${item.id}.json`), JSON.stringify({ mode: "benchmark-replay", clinicalGold: false, scenario: item.scenario, review }, null, 2) + "\n");
        results.push({ id: item.id, engineeringChecksPassed: true, clinicalGrade: null, decisions: review.comparatorAssessments.map(({ nctId, decision }) => ({ nctId, decision })), error: null });
    }
    catch (error) {
        results.push({ id: item.id, engineeringChecksPassed: false, clinicalGrade: null, decisions: [], error: error instanceof Error ? error.message : String(error) });
    }
}
const report = { datasetVersion: dataset.datasetVersion, split: dataset.split, mode: "offline-snapshot-replay", clinicalGold: false, recordedAt: new Date().toISOString(), casesExecuted: results.length, engineeringChecksPassed: results.filter((result) => result.engineeringChecksPassed).length, expertAdjudicatedCases: 0, clinicalMetrics: null, results };
if (output)
    await writeFile(join(output, "summary.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
if (report.engineeringChecksPassed !== report.casesExecuted)
    process.exitCode = 1;
