import assert from "node:assert/strict";
import test from "node:test";
import { ClinicalTrialsSearchTool } from "../src/tools/clinical-trials.ts";
import { createState } from "../src/state.ts";

test("registry preserves nested design fields and effective record date", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ studies: [{ protocolSection: {
    identificationModule: { nctId: "NCT00000001", briefTitle: "Synthetic parsing fixture" },
    statusModule: { overallStatus: "RECRUITING", lastUpdatePostDateStruct: { date: "2024-01-15" } },
    eligibilityModule: { minimumAge: "18 Years", maximumAge: "70 Years", sex: "ALL", healthyVolunteers: false },
    outcomesModule: { primaryOutcomes: [{ measure: "Synthetic outcome", timeFrame: "24 weeks", description: "Synthetic assessment" }] },
    designModule: { phases: ["PHASE2"], enrollmentInfo: { count: 60 }, designInfo: { allocation: "RANDOMIZED", maskingInfo: { masking: "DOUBLE" } } },
  } }] }), { status: 200, headers: { "content-type": "application/json" } });
  try {
    const result = await new ClinicalTrialsSearchTool().execute(createState({ condition: "synthetic", phase: "Phase 2" }), { kind: "use-tool", tool: "clinical-trials-search", mode: "focused", reason: "fixture" }, new AbortController().signal);
    assert.equal(result.ok, true);
    assert.equal(result.trials?.[0]?.populationCharacteristics?.healthyVolunteers, false);
    assert.equal(result.trials?.[0]?.primaryOutcomes[0]?.description, "Synthetic assessment");
    assert.equal(result.trials?.[0]?.allocation, "RANDOMIZED");
    assert.equal(result.trials?.[0]?.masking, "DOUBLE");
    assert.equal(result.trials?.[0]?.recordUpdatedAt, "2024-01-15");
  } finally { globalThis.fetch = original; }
});
