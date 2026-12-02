import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { createHandler } from "../src/http-app.ts";
import { RegistryChangeAgent } from "../src/agent.ts";
import { fixtureRegistry, ID } from "../evals/fixtures.ts";

test("HTTP app serves the real UI, rejects unsafe/invalid requests and streams a verified result", async () => {
  const server = createServer(
    createHandler({
      makeAgent: () => new RegistryChangeAgent({ registry: fixtureRegistry() }),
      modelAvailable: false,
    }),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}`;
    const page = await fetch(base);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /See what changed/);
    assert.match(
      page.headers.get("content-security-policy") ?? "",
      /script-src 'self'/,
    );
    assert.equal((await fetch(base + "/.env")).status, 404);
    assert.equal((await fetch(base + "/presentation.js")).status, 200);
    const post = (body: object, origin = base) =>
      fetch(base + "/api/review/stream", {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body: JSON.stringify(body),
      });
    assert.equal(
      (await post({ goal: ID }, "https://unrelated.example")).status,
      403,
    );
    assert.equal((await post({ goal: "NCT12" })).status, 400);
    const response = await post({ goal: ID });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /x-ndjson/);
    const events = (await response.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.equal(events.at(-1).type, "result");
    assert.equal(events.at(-1).report.status, "complete");
    assert.equal(
      events.at(-1).report.comparison.differences[0].before.value,
      80,
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test("finished progress stops its animation and restores the review controls", async () => {
  const source = await readFile(
    new URL("../public/app.js", import.meta.url),
    "utf8",
  );
  const start = source.indexOf("function finish(");
  const end = source.indexOf("\nfunction render(", start);
  assert.ok(start >= 0 && end > start);
  const classes = new Set(["running"]);
  const nodes: Record<string, any> = {
    progress: { classList: { remove: (name: string) => classes.delete(name) } },
    "progress-icon": {},
    "progress-title": {},
    start: { disabled: true },
    goal: { disabled: true },
    "from-date": { disabled: true },
    "to-date": { disabled: true },
    cancel: { hidden: false },
  };
  const context = vm.createContext({
    $: (id: string) => nodes[id],
    clock: 1,
    controller: {},
    clearInterval() {},
  });
  vm.runInContext(
    source.slice(start, end) + '\nfinish("Review complete");',
    context,
  );
  assert.ok(!classes.has("running"));
  assert.equal(nodes["progress-icon"].textContent, "✓");
  assert.equal(nodes.start.disabled, false);
  for (const id of ["goal","from-date","to-date"]) assert.equal(nodes[id].disabled,false);
  assert.equal(nodes.cancel.hidden, true);
});
