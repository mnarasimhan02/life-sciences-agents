import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import health from "../api/health.ts";
import extract from "../api/extract.ts";
import review from "../api/review.ts";
import stream from "../api/review/stream.ts";

// Exercise deployed adapters over HTTP without invoking paid model services.
test("Vercel adapters preserve health, validation and streamed error responses", async () => {
  for (const [handler, method, expectedStatus] of [
    [health, "GET", 200], [extract, "POST", 400], [review, "POST", 400], [stream, "POST", 200],
  ] as const) {
    const server = createServer(handler);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      assert.ok(address && typeof address !== "string");
      const response = await fetch(`http://127.0.0.1:${address.port}/rewritten-entry`, {
        method, ...(method === "POST" ? { body: "{}", headers: { "content-type": "application/json" } } : {}),
      });
      assert.equal(response.status, expectedStatus);
      const body = await response.text();
      if (handler === health) assert.equal(JSON.parse(body).status, "ok");
      else if (handler === stream) {
        assert.match(response.headers.get("content-type") ?? "", /application\/x-ndjson/);
        assert.equal(JSON.parse(body.trim()).type, "error");
      } else assert.ok(JSON.parse(body).error);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  }
});
