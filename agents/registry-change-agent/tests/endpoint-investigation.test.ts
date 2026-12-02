import { realArchiveSubject } from "../evals/endpoint-real-archive.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  cases,
  FrozenRegistry,
  noPublicationLookup,
} from "../evals/endpoint-archive.ts";
import { ID, payload, current } from "../evals/fixtures.ts";
import {
  investigateEndpoint,
  wordingPosition,
  EndpointSession,
  boundedEndpointSearch,
} from "../src/endpoint-investigation.ts";
import { resolveGoal, selectVersions } from "../src/goal.ts";
import { makeSource } from "../src/registry.ts";
for (const data of cases)
  test(data.id, async () => {
    const result = await investigateEndpoint(
      { nctId: ID, term: "Month 6" },
      { registry: new FrozenRegistry(data), transport: noPublicationLookup },
    );
    assert.equal(result.firstObservedVersion, data.expectedFirst);
    assert.equal(result.firstAppearanceEstablished, data.established);
    assert.equal(result.amendmentEstablished, false);
    assert.equal(result.clinicalPrecedentEstablished, false);
    assert.ok(
      result.observations.some(
        (o) =>
          o.version + 1 === result.firstObservedVersion &&
          o.excerpt?.includes("Month 6"),
      ),
    );
    if (data.id.includes("results-wording")) {
      assert.equal(
        result.observations.find((o) => o.version === 1)!.registeredMatch,
        false,
      );
      assert.equal(
        result.observations.find((o) => o.version === 1)!.resultsMatch,
        true,
      );
    }
  });
test("inspection budget cannot prove a first appearance from uninspected versions", async () => {
  const session = new EndpointSession(
    { nctId: ID, term: "Month 6" },
    new FrozenRegistry(cases[0]!),
    AbortSignal.timeout(3000),
    noPublicationLookup,
    1,
  );
  await session.initialize();
  await boundedEndpointSearch(session);
  const result = session.result("bounded-evidence-search");
  assert.equal(result.firstAppearanceEstablished, false);
  assert.equal(result.firstObservedVersion, null);
  assert.equal(result.versionReadAttempts, 1);
});
test("wrong study responses never enter the endpoint evidence ledger", async () => {
  const registry = new FrozenRegistry(cases[0]!);
  registry.current = async () =>
    makeSource(
      "current",
      "NCT00000002",
      { protocolSection: { identificationModule: { nctId: "NCT00000002" } } },
      "https://clinicaltrials.gov/api/v2/studies/NCT00000002",
    );
  const result = await investigateEndpoint(
    { nctId: ID, term: "Month 6" },
    { registry, transport: noPublicationLookup },
  );
  assert.equal(result.observations.length, 0);
  assert.equal(result.status, "unresolved");
});
test("default newest pair, first/latest and exact archived pairs are distinct", () => {
  const versions = [0, 1, 2].map((version) => ({
    version,
    date: "2020-01-01",
  }));
  assert.deepEqual(
    selectVersions(
      versions,
      resolveGoal({ goal: `https://clinicaltrials.gov/study/${ID}` }).scope,
    ).map((v) => v.version),
    [1, 2],
  );
  assert.deepEqual(
    selectVersions(
      versions,
      resolveGoal({ goal: `${ID} first to latest` }).scope,
    ).map((v) => v.version),
    [0, 2],
  );
  assert.deepEqual(
    selectVersions(
      versions,
      resolveGoal({ goal: ID, beforeVersion: 0, afterVersion: 1 }).scope,
    ).map((v) => v.version),
    [0, 1],
  );
  assert.throws(() =>
    resolveGoal({ goal: ID, beforeVersion: 2, afterVersion: 0 }),
  );
});
test("unreported primary outcomes do not establish absence of the wording", async () => {
  const registry = new FrozenRegistry(cases[0]!);
  const original = registry.version.bind(registry);
  registry.version = async (id, v) =>
    v.version === 0
      ? makeSource(
          "historical",
          ID,
          { protocolSection: { identificationModule: { nctId: ID } } },
          `https://clinicaltrials.gov/api/int/studies/${ID}/history/0`,
          0,
          v.date,
        )
      : original(id, v);
  const result = await investigateEndpoint(
    { nctId: ID, term: "Month 6" },
    { registry, transport: noPublicationLookup },
  );
  assert.equal(result.firstAppearanceEstablished, false);
});

test("invalid investigation parameters cannot start a research run", async () => {
  await assert.rejects(
    investigateEndpoint({ nctId: "NCT12", term: "Month 6" }),
    /valid NCT/,
  );
  await assert.rejects(
    investigateEndpoint({ nctId: ID, term: "" }),
    /valid NCT/,
  );
});

test("genuine KEYNOTE archive cannot prove first appearance across missing records", async () => {
  const subject = await realArchiveSubject();
  const result = await investigateEndpoint(
    { nctId: subject.nctId, term: "Month 6" },
    { registry: subject.registry, transport: noPublicationLookup },
  );
  assert.equal(result.firstObservedVersion, 48);
  assert.equal(result.firstAppearanceEstablished, false);
  assert.equal(result.uninspectedVersions.length, 46);
  assert.equal(result.amendmentEstablished, false);
  assert.ok(
    result.observations
      .find((o) => o.version === 47)
      ?.excerpt?.includes("Month 6"),
  );
});

test("Month 6 is not confused with Month 60 or Month 6.5", () => {
  assert.equal(wordingPosition("PFS at Month 60", "Month 6"), -1);
  assert.equal(wordingPosition("PFS at Month 6.5", "Month 6"), -1);
  assert.ok(wordingPosition("PFS at Month 6.", "Month 6") >= 0);
  assert.ok(wordingPosition("Hb <9; no prior treatment", "<9") >= 0);
});
