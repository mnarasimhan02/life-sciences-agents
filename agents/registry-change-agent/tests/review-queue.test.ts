import test from "node:test";
import assert from "node:assert/strict";
import {
  reviewQueue,
  appendHighlighted,
  highlightedDifference,
  changedPassages,
} from "../public/review-queue.js";
import { RegistryChangeAgent } from "../src/agent.ts";
import { fixtureRegistry } from "../evals/fixtures.ts";
test("one enrollment update is one queue item and never suggests statistical review", async () => {
  const r = await new RegistryChangeAgent({
    registry: fixtureRegistry(),
  }).review({ goal: "NCT00000001" });
  const queue = reviewQueue(r);
  assert.equal(queue.filter((row) => row.id === "enrollment").length, 1);
  assert.doesNotMatch(
    queue.find((row) => row.id === "enrollment")!.summary,
    /statistic/i,
  );
});
test("exact highlights preserve clinical operators and negation", () => {
  const diff = highlightedDifference(
    "No prior therapy; steroids <= 3 days",
    "No prior therapy; steroids < 3 days",
  );
  assert.equal(
    diff.before.map((t) => t.text).join(""),
    "No prior therapy; steroids <= 3 days",
  );
  assert.equal(
    diff.after.map((t) => t.text).join(""),
    "No prior therapy; steroids < 3 days",
  );
  assert.ok(
    changedPassages(diff.before).some((t) => t.changed && t.text === "<="),
  );
  assert.ok(
    changedPassages(diff.after).some((t) => t.changed && t.text === "<"),
  );
});

test("highlight rendering preserves spaces and clinical inequalities as text", () => {
  const children: Array<{ textContent: string }> = [];
  const doc = { createElement: () => ({ textContent: "" }) };
  const parent = {
    append: (node: unknown) => children.push(node as { textContent: string }),
  };
  appendHighlighted(
    doc,
    parent,
    highlightedDifference("Steroids <= 3 days", "Steroids < 3 days").after,
  );
  assert.equal(
    children.map((node) => node.textContent).join(""),
    "Steroids < 3 days",
  );
});
test("an insertion includes unchanged earlier context instead of an empty excerpt", () => {
  const diff = highlightedDifference(
    "Response to treatment. The PFS rate was calculated.",
    "Response to treatment. The data cutoff was May 2016. The PFS rate was calculated.",
  );
  assert.match(
    changedPassages(diff.before)
      .map((t) => t.text)
      .join(""),
    /PFS rate/,
  );
  assert.ok(diff.after.some((t) => t.changed && t.text.includes("cutoff")));
});
