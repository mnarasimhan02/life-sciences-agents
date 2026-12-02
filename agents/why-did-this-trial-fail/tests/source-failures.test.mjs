import assert from "node:assert/strict";
import test from "node:test";
import { reasoningTestApi } from "../app/api/investigate/route.ts";

for (const kind of ["optional-json", "required-json", "optional-text"]) {
  test(`${kind} handles a response body failure within the source boundary`, async () => {
    const original = globalThis.fetch;
    globalThis.fetch = async (_url, options) => {
      assert.ok(options.signal instanceof AbortSignal);
      return { ok: true, json: async () => { throw new Error("truncated source body"); }, text: async () => { throw new Error("truncated source body"); } };
    };
    try {
      if (kind === "required-json") await assert.rejects(reasoningTestApi.getJson("https://example.test/source"), /truncated source body/);
      else if (kind === "optional-json") assert.equal(await reasoningTestApi.getJson("https://example.test/source", true), null);
      else assert.equal(await reasoningTestApi.getText("https://example.test/source"), "");
    } finally { globalThis.fetch = original; }
  });
}
