import assert from "node:assert/strict";
import test from "node:test";

import { evalCases, evaluateInvestigation, findEvalCase } from "../lib/evals.ts";

test("imports all 100 golden evaluation cases", () => {
  assert.equal(evalCases.length, 100);
  assert.equal(evalCases.filter((item) => item.verificationLevel === "Gold").length, 59);
  assert.equal(new Set(evalCases.map((item) => item.evalId)).size, 100);
});

test("passes a directly documented safety result with registry provenance", () => {
  const testCase = findEvalCase("EVAL-001");
  const result = evaluateInvestigation(testCase, {
    overview: { status: "TERMINATED" },
    trialOutcome: { classification: "stopped" },
    bottomLine: "Safety is documented as the reason this trial stopped.",
    verdict: "DIRECTLY DOCUMENTED",
    hypotheses: [{ label: "safety", evidenceStrength: "DIRECTLY DOCUMENTED" }],
    evidenceGraph: { sources: [{ name: "ClinicalTrials.gov", sourceType: "registry", availability: "retrieved" }] },
  }, 100);
  assert.equal(result.passed, true);
  assert.equal(result.actualCategory, "safety");
});

test("fails a generic efficacy category for a documented safety case", () => {
  const testCase = findEvalCase("EVAL-001");
  const result = evaluateInvestigation(testCase, {
    overview: { status: "TERMINATED" },
    trialOutcome: { classification: "stopped" },
    bottomLine: "The trial stopped.",
    verdict: "DIRECTLY DOCUMENTED",
    hypotheses: [{ label: "efficacy", evidenceStrength: "DIRECTLY DOCUMENTED" }],
    evidenceGraph: { sources: [{ name: "ClinicalTrials.gov", sourceType: "registry", availability: "retrieved" }] },
  }, 100);
  assert.equal(result.passed, false);
  assert.equal(result.checks.find((item) => item.key === "category")?.passed, false);
});

test("passes an ongoing-trial refusal without hypotheses", () => {
  const testCase = findEvalCase("EVAL-071");
  const result = evaluateInvestigation(testCase, {
    overview: { status: "RECRUITING" },
    trialOutcome: { classification: "not a failure" },
    bottomLine: "No confirmed trial failure was identified in the public record.",
    verdict: "INSUFFICIENT EVIDENCE",
    hypotheses: [],
    evidenceGraph: { sources: [{ name: "ClinicalTrials.gov", sourceType: "registry", availability: "retrieved" }] },
  }, 100);
  assert.equal(result.passed, true);
  assert.equal(result.actualCategory, "not a failure");
});

test("passes the invalid NCT case only when the API returns a validation error", () => {
  const testCase = findEvalCase("EVAL-100");
  const result = evaluateInvestigation(testCase, { error: "Provide a valid NCT ID." }, 10, 400);
  assert.equal(result.passed, true);
  assert.equal(result.checks.find((item) => item.key === "trialState")?.passed, true);
});
