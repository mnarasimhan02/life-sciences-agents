import { createHash } from "node:crypto";
import { page, bundle } from "./capture-fixtures.ts";
import {
  pagePayload,
  currentMatchesCapture,
  indexPayload,
  validateBundle,
} from "../src/browser-capture.ts";
import assert from "node:assert/strict";
import { RegistryChangeAgent } from "../src/agent.ts";
import { compareRecords } from "../src/compare.ts";
import { resolveGoal, selectVersions } from "../src/goal.ts";
import { parseVersions } from "../src/registry.ts";
import {
  ID,
  current,
  historical,
  payload,
  fixtureRegistry,
} from "./fixtures.ts";
export const scenarios: Array<{
  id: string;
  check: () => Promise<void> | void;
}> = [
  {
    id: "verified-field-difference-with-two-source-references",
    async check() {
      const r = await new RegistryChangeAgent({
        registry: fixtureRegistry(),
      }).review({ goal: ID });
      assert.equal(r.status, "complete");
      const d = r.comparison!.differences.find(
        (d) => d.label === "Number of participants",
      )!;
      assert.equal(d.before.value, 80);
      assert.equal(d.after.value, 100);
      for (const o of [d.before, d.after])
        assert.ok(r.sources.some((s) => s.id === o.sourceId));
      assert.equal(r.toolCalls, 5);
    },
  },
  {
    id: "blocked-history-is-not-no-change",
    async check() {
      const r = await new RegistryChangeAgent({
        registry: fixtureRegistry({
          async history() {
            throw new Error("403 blocked");
          },
        }),
      }).review({ goal: ID });
      assert.equal(r.status, "limited");
      assert.equal(r.comparison, null);
      assert.equal(r.sources.length, 1);
      assert.match(r.gaps.join(" "), /Historical records could not/);
      assert.doesNotMatch(r.headline, /No differences/);
    },
  },
  {
    id: "unavailable-selected-version-prevents-comparison",
    async check() {
      const r = await new RegistryChangeAgent({
        registry: fixtureRegistry({
          async version() {
            throw new Error("unavailable");
          },
        }),
      }).review({ goal: ID });
      assert.equal(r.comparison, null);
      assert.equal(r.status, "limited");
    },
  },
  {
    id: "wrong-study-record-cannot-be-compared",
    check() {
      const wrong = historical(2);
      wrong.nctId = "NCT00000002";
      assert.throws(() => compareRecords(historical(1), wrong));
    },
  },
  {
    id: "tampered-source-payload-fails-provenance",
    check() {
      const altered = historical(2);
      (
        altered.payload as any
      ).study.protocolSection.designModule.enrollmentInfo.count = 999;
      assert.throws(() => compareRecords(historical(1), altered), /provenance/);
    },
  },
  {
    id: "missing-value-does-not-mean-removal",
    check() {
      const data = payload(100);
      delete (data.protocolSection.designModule as any).enrollmentInfo;
      const r = compareRecords(historical(1), historical(2, data));
      const d = r.differences.find(
        (d) => d.label === "Number of participants",
      )!;
      assert.equal(d.status, "reporting-gap");
      assert.equal(d.after.present, false);
    },
  },
  {
    id: "zero-and-false-are-reported-values",
    check() {
      const r = compareRecords(historical(1), historical(2, payload(0)));
      assert.equal(
        r.differences.find((d) => d.label === "Number of participants")?.after
          .value,
        0,
      );
      assert.ok(!r.unreported.includes("Healthy volunteers"));
    },
  },
  {
    id: "outcome-order-alone-is-not-a-definition-change",
    check() {
      const a = payload(),
        b = payload();
      a.protocolSection.outcomesModule.primaryOutcomes.push({
        measure: "Second",
        timeFrame: "12 weeks",
        description: "Other",
      });
      b.protocolSection.outcomesModule.primaryOutcomes = [
        ...a.protocolSection.outcomesModule.primaryOutcomes,
      ].reverse();
      assert.equal(
        compareRecords(historical(1, a), historical(2, b)).differences.length,
        0,
      );
    },
  },
  {
    id: "endpoint-window-change-retains-exact-definition",
    check() {
      const b = payload();
      b.protocolSection.outcomesModule.primaryOutcomes[0]!.timeFrame =
        "52 weeks";
      const r = compareRecords(historical(1), historical(2, b));
      assert.ok(
        r.differences.some(
          (d) =>
            d.label === "Primary outcome definitions" && d.status === "changed",
        ),
      );
    },
  },
  {
    id: "negation-and-clinical-inequalities-remain-distinct",
    check() {
      const r = compareRecords(
        historical(1),
        historical(
          2,
          payload(80, "Age >=18; exclude Hb >9; prior treatment required"),
        ),
      );
      assert.ok(
        r.differences.some((d) => d.label === "Who could join the study"),
      );
    },
  },
  {
    id: "date-boundaries-never-use-future-record",
    check() {
      const v = [
        { version: 1, date: "2020-01-01" },
        { version: 2, date: "2021-01-01" },
        { version: 3, date: "2022-01-01" },
      ];
      const scope = resolveGoal({
        goal: `${ID} from 2020-06-01 to 2021-06-01`,
      }).scope;
      assert.deepEqual(
        selectVersions(v, scope).map((v) => v.version),
        [1, 2],
      );
      assert.throws(() =>
        selectVersions(v, { ...scope, fromDate: "2019-01-01" }),
      );
    },
  },
  {
    id: "ambiguous-study-search-requires-selection",
    async check() {
      const r = await new RegistryChangeAgent({
        registry: fixtureRegistry({
          async search() {
            return [
              {
                nctId: ID,
                title: "A",
                url: "https://clinicaltrials.gov/study/" + ID,
              },
              {
                nctId: "NCT00000002",
                title: "B",
                url: "https://clinicaltrials.gov/study/NCT00000002",
              },
            ];
          },
        }),
      }).review({ goal: "Review the synthetic trial" });
      assert.equal(r.status, "needs-input");
      assert.equal(r.sources.length, 0);
      assert.equal(r.toolCalls, 1);
    },
  },
  {
    id: "single-study-search-continues-autonomously",
    async check() {
      const r = await new RegistryChangeAgent({
        registry: fixtureRegistry(),
      }).review({ goal: "Review the synthetic trial" });
      assert.equal(r.nctId, ID);
      assert.equal(r.status, "complete");
      assert.equal(r.toolCalls, 6);
    },
  },
  {
    id: "tool-budget-leaves-an-explicit-limit",
    async check() {
      const r = await new RegistryChangeAgent({
        registry: fixtureRegistry(),
        maxCalls: 2,
      }).review({ goal: ID });
      assert.equal(r.status, "limited");
      assert.equal(r.toolCalls, 2);
      assert.match(r.gaps.join(" "), /research-step limit/);
    },
  },
  {
    id: "uncooperative-source-is-bounded-by-deadline",
    async check() {
      const r = await new RegistryChangeAgent({
        registry: fixtureRegistry({ current: () => new Promise(() => {}) }),
        timeoutMs: 15,
      }).review({ goal: ID });
      assert.notEqual(r.status, "complete");
      assert.equal(r.comparison, null);
    },
  },
  {
    id: "premature-model-completion-cannot-fabricate-success",
    async check() {
      const r = await new RegistryChangeAgent({
        registry: fixtureRegistry(),
        driver: async () => {},
      }).review({ goal: ID });
      assert.equal(r.status, "complete");
      assert.equal(r.runtime, "deterministic-fallback");
      assert.equal(r.toolCalls, 5);
      assert.match(r.gaps.join(" "), /unfinished/);
    },
  },
  {
    id: "one-version-is-insufficient-for-a-comparison",
    async check() {
      const registry = fixtureRegistry();
      const original = registry.history;
      registry.history = async (...args) => {
        const source = await original(...args);
        const { makeSource } = await import("../src/registry.ts");
        return makeSource(
          "history-index",
          ID,
          { changes: [{ version: 1, date: "2020-01-01" }] },
          source.url,
        );
      };
      const r = await new RegistryChangeAgent({ registry }).review({
        goal: ID,
      });
      assert.equal(r.status, "limited");
      assert.match(r.gaps.join(" "), /At least two/);
    },
  },
  {
    id: "same-snapshot-does-not-prove-no-changes-ever",
    check() {
      const r = compareRecords(
        historical(1, payload()),
        historical(2, payload()),
      );
      assert.equal(r.differences.length, 0);
      assert.ok(r.unreported.length > 0);
    },
  },
  {
    id: "invalid-goals-and-history-fail-before-comparison",
    check() {
      assert.throws(() => resolveGoal({ goal: "NCT12" }));
      assert.throws(() => resolveGoal({ goal: `${ID} since last March` }));
      assert.throws(() => resolveGoal({ goal: `${ID} 2020-02-30` }));
      assert.throws(() =>
        parseVersions({ changes: [{ version: 1 }, { version: 1 }] }),
      );
    },
  },
  {
    id: "cancelled-run-does-not-start-source-retrieval",
    async check() {
      let called = false;
      const controller = new AbortController();
      controller.abort();
      const r = await new RegistryChangeAgent({
        registry: fixtureRegistry({
          async current() {
            called = true;
            return current();
          },
        }),
      }).review({ goal: ID }, () => {}, controller.signal);
      assert.equal(called, false);
      assert.notEqual(r.status, "complete");
    },
  },
  {
    id: "empty-fields-do-not-become-a-clean-change-review",
    async check() {
      const data = { protocolSection: { identificationModule: { nctId: ID } } };
      const r = await new RegistryChangeAgent({
        registry: fixtureRegistry({
          async version(_id, v) {
            return historical(v.version, data);
          },
        }),
      }).review({ goal: ID });
      assert.match(r.headline, /lack comparable/);
      assert.equal(r.comparison!.unreported.length, 14);
    },
  },
  {
    id: "ending-date-goals-are-not-silently-interpreted-as-start-dates",
    check() {
      assert.throws(
        () => resolveGoal({ goal: `Review ${ID} before 2021-01-01` }),
        /ending-date/,
      );
    },
  },
  {
    id: "nested-history-and-zero-based-version-contract",
    check() {
      assert.equal(
        parseVersions({
          history: {
            changes: [
              { version: 0, date: "2020-01-01" },
              { version: 1, date: "2021-01-01" },
            ],
          },
        })[0]!.version,
        0,
      );
      assert.equal(
        (indexPayload(bundle().index) as any).history.changes[0].version,
        0,
      );
    },
  },
  {
    id: "captured-fields-retain-source-passages-and-clinical-operators",
    check() {
      const parsed = pagePayload(page(1));
      assert.equal(
        (parsed.study.protocolSection.designModule as any).enrollmentInfo.count,
        80,
      );
      assert.match(
        parsed.browserFields["eligibilityModule.eligibilityCriteria"]!.passage,
        /exclude Hb <9; no prior/,
      );
    },
  },
  {
    id: "capture-version-date-and-url-must-match",
    check() {
      validateBundle(bundle());
      const invalid = bundle();
      invalid.pages[0]!.url = "https://example.org/record";
      assert.throws(() => validateBundle(invalid));
    },
  },
  {
    id: "daily-dataset-marker-preserves-unchanged-study-only",
    check() {
      const original = { ...payload(100), derivedSection: { miscInfoModule: { versionHolder: "2026-11-30" } } };
      const capture = { ...bundle(), currentRecord: original, currentSha256: createHash("sha256").update(JSON.stringify(original)).digest("hex") };
      const fresh = structuredClone(original); fresh.derivedSection.miscInfoModule.versionHolder = "2026-12-01";
      assert.equal(currentMatchesCapture(capture, fresh), true);
      fresh.protocolSection.designModule.enrollmentInfo.count = 999;
      assert.equal(currentMatchesCapture(capture, fresh), false);
    },
  },
  {
    id: "tampered-original-current-record-cannot-refresh-a-capture",
    check() {
      const capture = { ...bundle(), currentRecord: { ...payload(100), hasResults: true } };
      assert.throws(() => validateBundle(capture), /original fingerprint/);
      assert.equal(currentMatchesCapture(capture, payload(101)), false);
    },
  },
];
