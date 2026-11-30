import test from "node:test";
import assert from "node:assert/strict";
import {
  Usage,
  setTracingDisabled,
  type Model,
  type ModelResponse,
} from "@openai/agents";
import { RegistryChangeAgent } from "../src/agent.ts";
import { createModelDriver } from "../src/model.ts";
import { fixtureRegistry, ID } from "../evals/fixtures.ts";
setTracingDisabled(true);
const final: ModelResponse = {
  usage: new Usage(),
  output: [
    {
      type: "message",
      role: "assistant",
      status: "completed",
      content: [{ type: "output_text", text: "Synthetic test completion" }],
    },
  ],
};
function model(responses: ModelResponse[]): Model {
  return {
    async getResponse() {
      return responses.shift() ?? final;
    },
    async *getStreamedResponse() {
      throw new Error("Not used by this scripted model");
    },
  };
}
const call = (name: string, id: number): ModelResponse => ({
  usage: new Usage(),
  output: [
    { type: "function_call", name, callId: `synthetic-${id}`, arguments: "{}" },
  ],
});
test("the actual SDK loop executes model-selected tools and produces only verified differences", async () => {
  const scripted = model([
    call("verify_current_record", 1),
    call("list_history", 2),
    call("retrieve_earlier_record", 3),
    call("retrieve_later_record", 4),
    call("compare_verified_records", 5),
    final,
  ]);
  const report = await new RegistryChangeAgent({
    registry: fixtureRegistry(),
    driver: createModelDriver(scripted),
  }).review({ goal: ID });
  assert.equal(report.runtime, "model-directed");
  assert.equal(report.status, "complete");
  assert.equal(report.toolCalls, 5);
  assert.equal(
    report.comparison?.differences.filter((d) => d.status === "changed").length,
    1,
  );
});
test("model output alone never becomes a factual change brief", async () => {
  const report = await new RegistryChangeAgent({
    registry: fixtureRegistry(),
    driver: createModelDriver(model([])),
  }).review({ goal: ID });
  assert.equal(report.runtime, "deterministic-fallback");
  assert.equal(report.status, "complete");
  assert.ok(!JSON.stringify(report).includes("Synthetic test completion"));
});
