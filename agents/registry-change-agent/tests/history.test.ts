import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  parseVersions,
  RegistryClient,
  verifySource,
} from "../src/registry.ts";
import { RegistryChangeAgent } from "../src/agent.ts";
import { compareRecords } from "../src/compare.ts";
import {
  indexPayload,
  currentMatchesCapture,
  pagePayload,
  saveBundle,
  loadBundle,
  validateBundle,
  type CaptureBundle,
  type PageCapture,
} from "../src/browser-capture.ts";
import { ID, current, payload, historical } from "../evals/fixtures.ts";
// Synthetic captures test parser/control behavior; they are not clinical source evidence.
import { page, bundle } from "../evals/capture-fixtures.ts";
async function saved<T>(work: (directory: string) => Promise<T>): Promise<T> {
  const directory = await mkdtemp(join(tmpdir(), "registry-history-"));
  try {
    await saveBundle(bundle(), directory);
    return await work(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
function transport(): typeof fetch {
  return async (url) =>
    String(url).includes("/api/v2/")
      ? Response.json(payload(100))
      : new Response("Forbidden", { status: 403 });
}

test("nested history includes API version zero without changing displayed numbering", () => {
  assert.deepEqual(
    parseVersions({
      history: {
        changes: [
          { version: 1, date: "2021-01-01" },
          { version: 0, date: "2020-01-01" },
        ],
      },
    }).map((v) => v.version),
    [0, 1],
  );
  assert.equal(
    (indexPayload(bundle().index) as any).history.changes[0].version,
    0,
  );
  assert.throws(() =>
    parseVersions({ history: { changes: [{ version: -1 }] } }),
  );
});
test("history discovery uses the published study query route and reads nested metadata", async () => {
  let requested = "";
  const registry = new RegistryClient(async (url) => {
    requested = String(url);
    return Response.json({
      history: {
        changes: [
          { version: 0, date: "2020-01-01" },
          { version: 1, date: "2021-01-01" },
        ],
      },
    });
  });
  const source = await registry.history(ID, AbortSignal.timeout(1000));
  assert.equal(
    requested,
    `https://clinicaltrials.gov/api/int/studies/${ID}?history=true`,
  );
  assert.equal(parseVersions(source.payload)[0]?.version, 0);
});
test("browser parsing preserves clinical text and binds every derived value to a passage", () => {
  const result = pagePayload(page(1));
  assert.equal(
    (result.study.protocolSection.designModule as any).enrollmentInfo.count,
    80,
  );
  assert.equal(
    (result.study.protocolSection.eligibilityModule as any).healthyVolunteers,
    false,
  );
  assert.match(
    result.browserFields["eligibilityModule.eligibilityCriteria"]!.passage,
    /exclude Hb <9; no prior/,
  );
  assert.equal(
    result.browserFields["designModule.enrollmentInfo.count"]!.passage,
    "80 [Estimated]",
  );
});
test("capture identity, version links, dates and duplicate pages must agree", () => {
  const bad = bundle();
  bad.pages[0]!.url = "https://untrusted.example/study/" + ID;
  assert.throws(() => validateBundle(bad));
  const badDate = bundle();
  badDate.pages[0]!.pageText = badDate.pages[0]!.pageText.replace(
    "2020-01-01",
    "2019-01-01",
  );
  assert.throws(() => validateBundle(badDate));
  const duplicate = bundle();
  duplicate.pages.push(duplicate.pages[0]!);
  assert.throws(() => validateBundle(duplicate));
});
test("blocked live requests can use genuine labelled captures and source-referenced differences", async () =>
  saved(async (directory) => {
    const report = await new RegistryChangeAgent({
      registry: new RegistryClient(transport(), directory),
    }).review({ goal: ID });
    assert.equal(report.status, "complete");
    assert.equal(
      report.comparison!.differences.find(
        (d) => d.label === "Number of participants",
      )!.before.value,
      80,
    );
    assert.equal(
      report.sources.filter((s) => s.retrievalMode === "browser-capture")
        .length,
      3,
    );
    assert.match(report.scopeNote, /version 1 .*version 2/);
    assert.match(report.gaps.join(" "), /captured from/);
    for (const d of report.comparison!.differences)
      assert.ok(d.before.passage && d.after.passage);
  }));
test("stale captures cannot claim historical comparison against an updated current record", async () =>
  saved(async (directory) => {
    await assert.rejects(
      () => loadBundle(ID, "f".repeat(64), directory),
      /no longer matches/,
    );
    const registry = new RegistryClient(
      async (url) =>
        String(url).includes("/api/v2/")
          ? Response.json(payload(999))
          : new Response("Forbidden", { status: 403 }),
      directory,
    );
    const r = await new RegistryChangeAgent({ registry }).review({ goal: ID });
    assert.equal(r.status, "limited");
    assert.equal(r.comparison, null);
  }));
test("altered projections fail even if their JSON hash is recomputed", async () =>
  saved(async (directory) => {
    const registry = new RegistryClient(transport(), directory);
    await registry.current(ID, AbortSignal.timeout(1000));
    await registry.history(ID, AbortSignal.timeout(1000));
    const source = await registry.version(
      ID,
      { version: 0, date: "2020-01-01" },
      AbortSignal.timeout(1000),
    );
    (
      source.payload as any
    ).study.protocolSection.designModule.enrollmentInfo.count = 999;
    source.sha256 = createHash("sha256")
      .update(JSON.stringify(source.payload))
      .digest("hex");
    assert.throws(() => verifySource(source), /retained source capture/);
  }));
test("mixed page and JSON representations cannot manufacture a field change", async () =>
  saved(async (directory) => {
    const registry = new RegistryClient(transport(), directory);
    await registry.current(ID, AbortSignal.timeout(1000));
    await registry.history(ID, AbortSignal.timeout(1000));
    const source = await registry.version(
      ID,
      { version: 0, date: "2020-01-01" },
      AbortSignal.timeout(1000),
    );
    assert.throws(
      () => compareRecords(source, historical(2)),
      /representations differ/,
    );
  }));
test("unretained versions remain unavailable rather than being replaced by current data", async () =>
  saved(async (directory) => {
    const registry = new RegistryClient(transport(), directory);
    await registry.current(ID, AbortSignal.timeout(1000));
    await registry.history(ID, AbortSignal.timeout(1000));
    await assert.rejects(
      () =>
        registry.version(
          ID,
          { version: 2, date: "2022-01-01" },
          AbortSignal.timeout(1000),
        ),
      /not in the verified/,
    );
  }));

// Synthetic records exercise freshness policy; they are not production evidence.
test("daily dataset metadata can change without invalidating unchanged study content", () => {
  const original = { ...payload(100), derivedSection: { miscInfoModule: { versionHolder: "2026-11-30", unchanged: true } } };
  const capture = { ...bundle(), currentRecord: original, currentSha256: createHash("sha256").update(JSON.stringify(original)).digest("hex") };
  validateBundle(capture);
  const fresh = structuredClone(original); fresh.derivedSection.miscInfoModule.versionHolder = "2026-12-01";
  assert.equal(currentMatchesCapture(capture, fresh), true);
  assert.equal(currentMatchesCapture(capture, { ...fresh, hasResults: true }), false);
  const altered = structuredClone(fresh); altered.protocolSection.designModule.enrollmentInfo.count = 999;
  assert.equal(currentMatchesCapture(capture, altered), false);
});
test("freshness exceptions require the original hash-verified current source record", () => {
  const original = payload(100);
  const capture = { ...bundle(), currentRecord: original, currentSha256: createHash("sha256").update(JSON.stringify(original)).digest("hex") };
  const tampered = { ...capture, currentRecord: { ...original, hasResults: true } };
  assert.throws(() => validateBundle(tampered), /original fingerprint/);
  assert.equal(currentMatchesCapture(tampered, { ...original, derivedSection: { miscInfoModule: { versionHolder: "2026-12-01" } } }), false);
});

test("history fallback checks retained study content across daily metadata refreshes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "registry-freshness-"));
  try {
    const original = { ...payload(100), derivedSection: { miscInfoModule: { versionHolder: "2026-11-30" } } };
    const capture = { ...bundle(), currentRecord: original, currentSha256: createHash("sha256").update(JSON.stringify(original)).digest("hex") };
    await saveBundle(capture, directory);
    const fresh = structuredClone(original); fresh.derivedSection.miscInfoModule.versionHolder = "2026-12-01";
    const client = new RegistryClient(async (url) => String(url).includes("/api/v2/") ? Response.json(fresh) : new Response("Forbidden", { status: 403 }), directory);
    await client.current(ID, new AbortController().signal);
    const history = await client.history(ID, new AbortController().signal);
    assert.equal(history.retrievalMode, "browser-capture");
    verifySource(history);
    fresh.protocolSection.designModule.enrollmentInfo.count = 999;
    await client.current(ID, new AbortController().signal);
    await assert.rejects(client.history(ID, new AbortController().signal));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
