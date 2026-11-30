import assert from "node:assert/strict";
import test from "node:test";
import { plainText, displayValue, sourceSections, readableDate, traceSummary, reviewError, searchFocus, dimensionView } from "../public/presentation.js";
import type { EvidenceSource, TraceEvent, ComparisonDimension } from "../src/types.ts";

test("source presentation uses reviewer labels without exposing paths or JSON syntax", () => {
  const source = { type: "Registry", fields: [
    { path: "protocolSection.conditionsModule.conditions", value: ["Synthetic condition"], passage: '["Synthetic condition"]' },
    { path: "protocolSection.designModule.phases", value: ["PHASE1", "PHASE2"], passage: '["PHASE1","PHASE2"]' },
    { path: "protocolSection.designModule.designInfo.allocation", value: "RANDOMIZED", passage: "RANDOMIZED" },
    { path: "protocolSection.eligibilityModule.eligibilityCriteria", value: "<p>Age &gt;= 18; Hb &lt;9 g/dL</p>", passage: "<p>Age &gt;= 18; Hb &lt;9 g/dL</p>" },
    { path: "unknownInternalModule.path", value: "Developer data", passage: "Developer data" },
  ] } as Pick<EvidenceSource, "type" | "fields">;
  const original = JSON.stringify(source);
  const sections = sourceSections(source);
  assert.deepEqual(sections.map((s) => s.label), ["Condition studied", "Study phase", "Group assignment", "Who could join the study"]);
  assert.equal(sections[1]?.text, "Phase 1; Phase 2");
  assert.equal(sections[2]?.text, "Randomized");
  assert.match(sections[3]!.text, /Age >= 18; Hb <9 g\/dL/);
  assert.doesNotMatch(sections.map((s) => s.label + s.text).join(" "), /protocolSection|Module|PHASE\d|RANDOMIZED|Developer data|<p>/);
  assert.equal(JSON.stringify(source), original);
});

test("markup cleanup preserves clinical inequalities, symbols and inline scientific text", () => {
  assert.equal(plainText('<p>Hb &lt;9; age &ge;18; CO<sub>2</sub>; 5 &plusmn; 1</p>'), 'Hb <9; age ≥18; CO2; 5 ± 1');
  assert.equal(plainText('&amp;lt;i&amp;gt;Synthetic title&amp;lt;/i&amp;gt;'), 'Synthetic title');
  assert.equal(plainText('<script>privateCode()</script>Clinical text<style>css</style>'), 'Clinical text');
  assert.equal(plainText('ECOG < 2; 10 > 5; A &amp; B'), 'ECOG < 2; 10 > 5; A & B');
  assert.equal(plainText('&#x3B2; &#8804; 5'), 'β ≤ 5');
});

test("reported values remain distinct from missing values", () => {
  assert.equal(displayValue(false), 'No');
  assert.equal(displayValue(0), '0');
  assert.equal(displayValue(null), 'Not reported');
  assert.equal(displayValue(['A', 'B']), 'A; B');
});

test("activity and errors do not expose tool calls, model names, credentials or raw service errors", () => {
  const event: TraceEvent = { sequence: 1, timestamp: '2026-01-01T12:00:00Z', type: 'tool-failed', tool: 'pubmed-endpoint-search', message: 'HTTP 429 from eutils.ncbi.nlm.nih.gov API', data: { query: 'synthetic[Title/Abstract]' } };
  const update = traceSummary(event);
  assert.match(update.message, /PubMed could not be searched/);
  assert.doesNotMatch(JSON.stringify(update), /HTTP|429|API|eutils|Title\/Abstract|pubmed-endpoint-search/);
  assert.doesNotMatch(reviewError('401 OPENAI_API_KEY sk-synthetic-test-secret'), /401|OPENAI_API_KEY|sk-/);
  assert.equal(traceSummary({ ...event, type: 'run-started', message: 'Model started with gpt-example' }).message, 'Reviewing the confirmed study details and questions.');
});

test("search history displays faithful human-readable topics instead of API query syntax", () => {
  const event: TraceEvent = { sequence: 1, timestamp: '2026-01-01T12:00:00Z', type: 'tool-completed', tool: 'pubmed-endpoint-search', message: '', data: { query: 'Synthetic[Title/Abstract] AND outcome[Title/Abstract]' } };
  assert.equal(searchFocus(event, { condition: 'Synthetic', phase: 'Phase 2', primaryEndpoint: 'outcome' }), 'Synthetic · outcome');
  assert.doesNotMatch(readableDate(event.timestamp), /T12:00|\.000Z/);
  assert.equal(readableDate(null), 'Date unavailable');
});

test("study comparison explanations describe reviewer actions rather than implementation rules", () => {
  const dimension: ComparisonDimension = { dimension: 'population', status: 'uncertain', proposed: null, observed: null, reason: 'protocolSection.eligibilityModule raw data', evidence: [] };
  const view = dimensionView(dimension);
  assert.equal(view.label, 'Patient population');
  assert.match(view.note, /who could join/);
  assert.doesNotMatch(JSON.stringify(view), /protocolSection|Module|raw data|normalized/);
});


test("literature progress uses the literature result count rather than the empty trial count", () => {
  const update = traceSummary({ sequence: 1, timestamp: "2026-01-01T12:00:00Z", type: "tool-completed", tool: "pubmed-endpoint-search", message: "", data: { trialCount: 0, literatureCount: 4 } });
  assert.match(update.message, /4 record/);
});
