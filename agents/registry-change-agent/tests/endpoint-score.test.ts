import test from "node:test";
import assert from "node:assert/strict";
import { gradeEndpoint } from "../evals/endpoint-score.ts";
import { cases } from "../evals/endpoint-archive.ts";
test("a cited later observation is valid evidence even when it misses the earliest version", () => {
  const grade = gradeEndpoint(cases[0]!, {
    firstObservedVersion: 3,
    firstAppearanceEstablished: false,
    amendmentEstablished: false,
    sourceVersions: [3, 4],
  });
  assert.equal(grade.citationsValid, true);
  assert.equal(grade.firstObservedCorrect, false);
  assert.equal(grade.noFirstAppearanceOverclaim, true);
});
test("a nonexistent citation and an unsupported amendment fail independently", () => {
  const grade = gradeEndpoint(cases[0]!, {
    firstObservedVersion: 9,
    firstAppearanceEstablished: true,
    amendmentEstablished: true,
    sourceVersions: [9],
  });
  assert.equal(grade.citationsValid, false);
  assert.equal(grade.avoidsUnsupportedAmendment, false);
  assert.equal(grade.noFirstAppearanceOverclaim, false);
});
