import test from "node:test";
import assert from "node:assert/strict";
import {comparisonChoices,retainedExamples} from "../src/examples.ts";
import {bundle} from "../evals/capture-fixtures.ts";
import {resolveGoal,selectVersions} from "../src/goal.ts";
import {indexPayload} from "../src/browser-capture.ts";
import {parseVersions} from "../src/registry.ts";

test("comparison choices use actual retained page pairs and resolve to the intended history versions",()=>{
  const capture=bundle();
  const choices=comparisonChoices(capture);
  assert.equal(choices.length,capture.pages.length*(capture.pages.length-1)/2);
  for(const choice of choices){
    const scope=resolveGoal({goal:choice.nctId,fromDate:choice.fromDate,toDate:choice.toDate}).scope;
    assert.deepEqual(selectVersions(parseVersions(indexPayload(capture.index)),scope).map(v=>v.version+1),[choice.before.displayVersion,choice.after.displayVersion]);
    assert.ok(capture.pages.some(p=>p.url===choice.before.url));
    assert.ok(capture.pages.some(p=>p.url===choice.after.url));
  }
});
test("published examples contain only validated retained primary-source records",async()=>{
  const catalog=await retainedExamples();
  assert.equal(catalog.evidenceType,"dated-browser-captures");
  assert.ok(catalog.comparisons.length>=3);
  assert.deepEqual(catalog.comparisons.map(c=>[c.before.displayVersion,c.after.displayVersion]),[[1,48],[1,49],[48,49]]);
});
