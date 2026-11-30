import assert from "node:assert/strict";
import test from "node:test";
import { buildReview } from "../src/analyzer.ts";
import { ProtocolDesignAgent } from "../src/agent.ts";
import { createState, applyResult } from "../src/state.ts";
import type { ComparableTrial, StudyConcept } from "../src/types.ts";
const concept: StudyConcept = { condition: "Synthetic condition", phase: "Phase 2", intervention: "Synthetic therapy", population: "Proposed population", primaryEndpoint: "Synthetic endpoint", comparator: "Synthetic control", enrollmentTarget: 80 };
const trial: ComparableTrial = { nctId: "NCT00000001", title: "Synthetic source fixture", status: "COMPLETED", phase: ["PHASE2"], conditions: [concept.condition], interventions: [concept.intervention!], primaryOutcomes: [{ measure: concept.primaryEndpoint!, timeFrame: "24 weeks", description: "Synthetic assessment" }], eligibilityCriteria: "A different population", enrollment: 60, allocation: "RANDOMIZED", masking: null, url: "https://clinicaltrials.gov/study/NCT00000001" };
function state(input = concept) { const state = createState(input); applyResult(state, { tool: "clinical-trials-search", ok: true, mode: "focused", query: "synthetic fixture query", trials: [trial] }); return state; }
test("summary separates reported endpoint use from unresolved comparator applicability", () => {
    const report = buildReview(state());
    assert.equal(report.comparableTrials.length, 0);
    assert.equal(report.clinicianSummary.questionAnswers.find((a) => a.question.topic === "endpoint")?.status, "needs-input");
    assert.match(report.clinicianSummary.questionAnswers.find((a) => a.question.topic === "endpoint")!.answer, /report the same endpoint label/);
    assert.equal(report.operationalAssessment.comparableEnrollmentMedian, null);
    assert.ok(report.clinicianSummary.inputGaps.some((gap) => gap.field === "endpointTimeFrame"));
    assert.ok(report.clinicianSummary.inputGaps.some((gap) => gap.field === "endpointAssessmentMethod"));
});
test("a reported endpoint label does not promote a population mismatch to a fully included comparator", () => {
    const report = buildReview(state({ ...concept, endpointTimeFrame: "24 weeks", endpointAssessmentMethod: "Synthetic assessment" }));
    assert.equal(report.comparableTrials.length, 0);
    const answer = report.clinicianSummary.questionAnswers.find((a) => a.question.topic === "endpoint")!;
    assert.equal(answer.status, "evidence-found");
    assert.match(answer.answer, /not validation or applicability/);
    for (const ref of answer.evidence)
        assert.ok(report.evidenceLibrary.some((source) => source.id === ref.sourceId && source.fields.some((field) => field.path === ref.fieldPath && field.passage === ref.passage)));
});
test("confirmed questions persist in order and custom questions are not answered from counts", () => {
    const questions: StudyConcept["reviewQuestions"] = [{ id: "custom-1", topic: "other", text: "Does this establish regulatory acceptance?" }, { id: "size", topic: "enrollment", text: "Can enrollment be benchmarked?" }];
    const report = buildReview(state({ ...concept, reviewQuestions: questions }));
    assert.deepEqual(report.clinicianSummary.questionAnswers.map((a) => a.question), questions);
    assert.equal(report.clinicianSummary.questionAnswers[0]?.status, "not-assessed");
    assert.match(report.clinicianSummary.questionAnswers[1]!.answer, /No defensible enrollment comparison/);
});
test("source failure is an interrupted assessment rather than negative evidence", () => {
    const s = createState(concept);
    applyResult(s, { tool: "clinical-trials-search", ok: false, mode: "focused", query: "synthetic query", error: "Injected outage" });
    const report = buildReview(s);
    assert.match(report.clinicianSummary.headline, /interrupted/);
    assert.ok(report.clinicianSummary.questionAnswers.every((a) => a.status === "not-assessed" && a.evidence.length === 0));
});
test("conflicting or unverifiable records cannot support summary observations", () => {
    const s = state();
    applyResult(s, { tool: "clinical-trials-search", ok: true, mode: "broadened", query: "conflicting fixture", trials: [{ ...trial, enrollment: 99 }] });
    assert.ok(buildReview(s).clinicianSummary.questionAnswers.every((answer) => answer.evidence.length === 0));
    const invalid = createState(concept);
    applyResult(invalid, { tool: "clinical-trials-search", ok: true, mode: "focused", query: "fixture", trials: [{ ...trial, url: "https://example.org/wrong-entity" }] });
    assert.ok(buildReview(invalid).clinicianSummary.questionAnswers.every((answer) => answer.evidence.length === 0));
});
test("invalid or duplicated review questions are rejected before tool use", async () => {
    const agent = new ProtocolDesignAgent({ tools: [] });
    await assert.rejects(() => agent.review({ ...concept, reviewQuestions: [] }), /one and ten/);
    await assert.rejects(() => agent.review({ ...concept, reviewQuestions: [{ id: "x", topic: "endpoint", text: "First" }, { id: "x", topic: "population", text: "Second" }] }), /unique/);
    await assert.rejects(() => agent.review({ ...concept, reviewQuestions: [{ id: "x", topic: "other", text: "x".repeat(501) }] }), /500/);
});


test("summary priorities follow the confirmed scope instead of unselected review topics", () => {
    const report = buildReview(state({ ...concept, reviewQuestions: [{ id: "size-only", topic: "enrollment", text: "Can enrollment be compared?" }] }));
    assert.equal(report.clinicianSummary.questionAnswers.length, 1);
    assert.ok(!report.clinicianSummary.inputGaps.some((gap) => gap.field === "endpointAssessmentMethod"));
    assert.doesNotMatch(report.clinicianSummary.headline, /clarify the endpoint/);
});
