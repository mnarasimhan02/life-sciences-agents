import test from "node:test";
import assert from "node:assert/strict";
import { RegistryClient } from "../src/registry.ts";
import { payload } from "../evals/fixtures.ts";
test("transient errors are retried and forbidden history is not bypassed", async () => {
  let calls = 0;
  const client = new RegistryClient(async () => {
    calls++;
    return calls === 1
      ? new Response("", { status: 503, headers: { "retry-after": "0" } })
      : Response.json(payload());
  });
  await client.current("NCT00000001", AbortSignal.timeout(2000));
  assert.equal(calls, 2);
  let blocked = 0;
  const forbidden = new RegistryClient(async () => {
    blocked++;
    return new Response("", { status: 403 });
  });
  await assert.rejects(() =>
    forbidden.history("NCT00000001", AbortSignal.timeout(2000)),
  );
  assert.equal(blocked, 1);
});
test("incorrect study identity is rejected before retention", async () => {
  const client = new RegistryClient(async () => Response.json(payload()));
  await assert.rejects(
    () => client.current("NCT00000002", AbortSignal.timeout(1000)),
    /does not match/,
  );
});
test("oversized source responses are rejected", async () => {
  const client = new RegistryClient(
    async () => new Response("x".repeat(4_000_001)),
  );
  await assert.rejects(
    () => client.current("NCT00000001", AbortSignal.timeout(2000)),
    /retrieval limit/,
  );
});

test("large valid study records remain retrievable within the bounded source limit",async()=>{
  const data={...payload(),resultsSection:{retainedSourceText:"x".repeat(2_200_000)}};
  const client=new RegistryClient(async()=>Response.json(data));
  const source=await client.current("NCT00000001",AbortSignal.timeout(3000));
  assert.equal(source.nctId,"NCT00000001");
  assert.deepEqual(source.payload,data);
});
