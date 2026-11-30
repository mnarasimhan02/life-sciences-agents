import assert from "node:assert/strict";
import test from "node:test";
import { buildReview } from "../src/analyzer.ts";
import { verifyFinding } from "../src/findings.ts";
import { createState, applyResult } from "../src/state.ts";
import { ProtocolDesignAgent } from "../src/agent.ts";
import type { ComparableTrial, StudyConcept, AgentTool } from "../src/types.ts";
const concept: StudyConcept = { condition: "synthetic condition", phase: "Phase 2", intervention: "synthetic therapy", population: "Age >18; treatment naive", primaryEndpoint: "synthetic endpoint", endpointTimeFrame: "24 weeks", endpointAssessmentMethod: "Assessed using synthetic method", enrollmentTarget: 80 };
function trial(id = 1): ComparableTrial { return { nctId: `NCT${String(id).padStart(8, "0")}`, title: "Synthetic", status: "COMPLETED", phase: ["PHASE2"], conditions: [concept.condition], interventions: [concept.intervention!], primaryOutcomes: [{ measure: concept.primaryEndpoint!, timeFrame: concept.endpointTimeFrame!, description: concept.endpointAssessmentMethod! }], eligibilityCriteria: concept.population!, enrollment: 60, allocation: null, masking: null, url: `https://clinicaltrials.gov/study/NCT${String(id).padStart(8, "0")}` }; }
function review(trials: ComparableTrial[], input = concept) { const state = createState(input); applyResult(state, { tool: "clinical-trials-search", ok: true, mode: "focused", query: "synthetic query", trials }); return buildReview(state); }
test("only included candidates contribute to aggregate precedent; citation IDs stay stable", () => {
    const excluded = { ...trial(), phase: ["PHASE3"], enrollment: 9999 };
    const report = review([excluded, trial(2), { ...trial(3), eligibilityCriteria: null }]);
    assert.deepEqual(report.comparatorAssessments.map((a) => a.decision), ["exclude", "include", "uncertain"]);
    assert.equal(report.candidateTrials.length, 3);
    assert.deepEqual(report.comparableTrials.map((r) => r.nctId), [trial(2).nctId]);
    assert.equal(report.operationalAssessment.comparableEnrollmentMedian, 60);
    assert.equal(report.endpointAssessment.precedentCount, 1);
    assert.deepEqual(report.designChecks.find((c) => c.choice === "Endpoint")?.sourceIds, ["R2"]);
});
test("same endpoint name with different windows or assessment descriptions is uncertain", () => {
    for (const patch of [{ timeFrame: "52 weeks" }, { description: "A different assessment method" }, { description: null }]) {
        const t = trial();
        t.primaryOutcomes[0] = { ...t.primaryOutcomes[0]!, ...patch };
        const report = review([t]);
        assert.equal(report.comparatorAssessments[0]?.decision, "uncertain");
        assert.equal(report.endpointAssessment.precedentCount, 0);
    }
});
test("different endpoint names and missing window never become semantic equivalence", () => {
    const r = review([trial()], { ...concept, primaryEndpoint: "synthetic endpoint (SE)", endpointTimeFrame: "" });
    assert.equal(r.comparatorAssessments[0]?.endpoint.decision, "uncertain");
    assert.equal(r.comparableTrials.length, 0);
});
test("comparison preserves eligibility operators and negation", () => {
    for (const population of ["Age <18; treatment naive", "Age >18; not treatment naive"]) {
        const report = review([trial()], { ...concept, population });
        assert.equal(report.comparatorAssessments[0]?.decision, "uncertain");
    }
});
test("missing setting is disclosed and supplied setting is never inferred from narrative occurrence", () => {
    const r = review([trial()], { ...concept, treatmentSetting: "treatment naive" });
    assert.equal(r.comparatorAssessments[0]?.dimensions.find((d) => d.dimension === "treatment-setting")?.status, "uncertain");
    assert.equal(r.comparableTrials.length, 0);
    assert.ok(review([trial()]).comparatorAssessments[0]?.applicabilityLimits.some((limit) => /Unspecified treatment setting/.test(limit)));
});
test("conflicting versions are cited and prevent inclusion", () => {
    const state = createState(concept);
    applyResult(state, { tool: "clinical-trials-search", ok: true, mode: "focused", query: "first", trials: [trial()] });
    applyResult(state, { tool: "clinical-trials-search", ok: true, mode: "broadened", query: "second", trials: [{ ...trial(), enrollment: 100 }] });
    const report = buildReview(state);
    assert.equal(report.comparableTrials.length, 0);
    const refs = report.comparatorAssessments[0]!.contradictoryEvidence;
    assert.ok(refs.length > 0);
    assert.ok(refs.every((ref) => report.evidenceLibrary.some((source) => source.id === ref.sourceId && source.fields.some((field) => field.path === ref.fieldPath && field.passage === ref.passage))));
    assert.ok(report.findings.some((finding) => finding.verification.status === "narrowed"));
});
test("verification suppresses altered values, wrong entities, fabricated passages and absent provenance", () => {
    const report = review([trial()]);
    const finding = report.findings.find((f) => f.claimType === "observation")!;
    const alterations = [
        { ...finding, scope: { ...finding.scope, nctId: "NCT99999999" } },
        { ...finding, evidence: [{ ...finding.evidence[0]!, passage: "fabricated" }] },
        { ...finding, observations: [{ ...finding.observations[0]!, value: "fabricated" }] },
    ];
    for (const altered of alterations)
        assert.equal(verifyFinding(altered, report.evidenceLibrary).verification.status, "suppressed");
    const suppressed = verifyFinding(finding, report.evidenceLibrary.map((s) => ({ ...s, query: null })));
    assert.equal(suppressed.verification.status, "suppressed");
    assert.doesNotMatch(suppressed.statement, /reports/);
});
test("many unscreened candidates still trigger a broadened search", async () => {
    const modes: string[] = [];
    const registry: AgentTool = { name: "clinical-trials-search", async execute(_state, decision) {
            const mode = decision.tool === "clinical-trials-search" ? decision.mode : "focused";
            modes.push(mode);
            return { tool: this.name, ok: true, mode, query: mode, trials: Array.from({ length: 6 }, (_, i) => ({ ...trial(i + 1), eligibilityCriteria: null })) };
        } };
    const report = await new ProtocolDesignAgent({ tools: [registry] }).review(concept);
    assert.deepEqual(modes, ["focused", "broadened"]);
    assert.equal(report.comparableTrials.length, 0);
    assert.equal(report.endpointAssessment.precedentCount, 0);
});
test("matching age fields alone cannot establish population applicability", () => {
    const t = { ...trial(), eligibilityCriteria: null, populationCharacteristics: { minimumAge: "18 Years", maximumAge: null, sex: "ALL", healthyVolunteers: false } };
    const { population: _, ...withoutNarrative } = concept;
    const report = review([t], { ...withoutNarrative, populationCriteria: { minimumAge: "18 Years" } });
    assert.equal(report.comparatorAssessments[0]?.decision, "uncertain");
});
