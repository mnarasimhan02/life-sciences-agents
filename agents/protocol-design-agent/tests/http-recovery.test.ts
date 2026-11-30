import assert from "node:assert/strict";
import test from "node:test";
import { getJson } from "../src/tools/http.ts";

test("rate limits recover and persistent service failure stays bounded", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => ++calls === 1
    ? new Response("rate limited", { status: 429, headers: { "retry-after": "0" } })
    : new Response('{"retrieved":true}', { status: 200 });
  try {
    assert.deepEqual(await getJson("https://example.org/fixture", new AbortController().signal), { retrieved: true });
    assert.equal(calls, 2);
    calls = 0;
    globalThis.fetch = async () => { calls += 1; return new Response("unavailable", { status: 503, headers: { "retry-after": "0" } }); };
    await assert.rejects(() => getJson("https://example.org/fixture", new AbortController().signal), /HTTP 503/);
    assert.equal(calls, 3);
  } finally { globalThis.fetch = original; }
});

test("retry waiting obeys cancellation", async () => {
  const original = globalThis.fetch;
  const controller = new AbortController();
  globalThis.fetch = async () => {
    queueMicrotask(() => controller.abort(new Error("test cancellation")));
    return new Response("rate limited", { status: 429, headers: { "retry-after": "60" } });
  };
  try {
    await assert.rejects(() => getJson("https://example.org/fixture", controller.signal), /abort/i);
  } finally { globalThis.fetch = original; }
});
