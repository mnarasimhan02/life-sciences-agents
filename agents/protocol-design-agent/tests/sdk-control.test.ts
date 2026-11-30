import assert from "node:assert/strict";
import test from "node:test";
import { Usage, setTracingDisabled, type Model, type ModelRequest, type ModelResponse } from "@openai/agents";
import { SdkProtocolDesignAgent } from "../src/sdk-agent.ts";
import type { AgentTool } from "../src/types.ts";

// Scripted model and source fixtures test runtime control, not model intelligence.
setTracingDisabled(true);
const final: ModelResponse = { usage: new Usage(), output: [{ type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: "Synthetic test completion." }] }] };
function scripted(responses: ModelResponse[]): Model & { requests: ModelRequest[] } {
  return { requests: [], async getResponse(request) { this.requests.push(request); return responses.shift() ?? final; }, async *getStreamedResponse() { throw new Error("Streaming not used in this fixture."); } };
}
const call = (name: string, args: object, id: number): ModelResponse => ({ usage: new Usage(), output: [{ type: "function_call", name, callId: `fixture-${id}`, arguments: JSON.stringify(args) }] });
const tools: AgentTool[] = [
  { name: "clinical-trials-search", async execute(_state, decision) { return { tool: this.name, ok: true, query: "synthetic registry query", mode: decision.tool === "clinical-trials-search" ? decision.mode : "focused", trials: [] }; } },
  { name: "pubmed-endpoint-search", async execute() { return { tool: this.name, ok: true, query: "synthetic literature query", literature: [] }; } },
];
const concept = { condition: "synthetic", phase: "Phase 2", primaryEndpoint: "synthetic endpoint" };

test("SDK completion gate returns missing evidence paths to the model and executes chosen tools", async () => {
  const model = scripted([final, call("search_comparable_trials", { mode: "focused", rationale: "Inspect the initial evidence" }, 1), call("search_comparable_trials", { mode: "broadened", rationale: "Broaden after empty results" }, 2), call("search_endpoint_literature", { rationale: "Inspect endpoint evidence" }, 3), final]);
  const result = await new SdkProtocolDesignAgent({ model, tools }).review(concept);
  assert.equal(result.review.status, "complete");
  assert.deepEqual(result.review.unresolvedPaths, []);
  assert.equal(result.review.budget.toolCallsUsed, 3);
  assert.ok(result.review.trace.some((e) => e.type === "replanned"));
  assert.ok(JSON.stringify(model.requests[1]?.input).includes("Runtime evidence gate"));
  assert.ok(model.requests.some((request) => JSON.stringify(request.input).includes("function_call_result")));
  assert.equal(result.review.comparableTrials.length, 0);
  assert.ok(result.review.evidenceGaps.some((gap) => /No comparable/.test(gap)));
});

test("SDK cannot report success when the model repeatedly skips required tools", async () => {
  const model = scripted([]);
  const result = await new SdkProtocolDesignAgent({ model, tools, budget: { maxSteps: 3 } }).review(concept);
  assert.equal(result.review.status, "failed");
  assert.equal(model.requests.length, 3);
  assert.match(result.review.stopReason ?? "", /completion gate failed/);
  assert.equal(result.review.evidenceLibrary.length, 0);
});

test("SDK model invocation is bounded even when the adapter ignores cancellation", async () => {
  const model = scripted([]);
  model.getResponse = () => new Promise(() => {});
  const result = await new SdkProtocolDesignAgent({ model, tools, budget: { timeoutMs: 20 } }).review(concept);
  assert.equal(result.review.status, "failed");
  assert.match(result.review.stopReason ?? "", /timed out/);
});
