// Synthetic frozen archives for engineering behavior, never production evidence.
import { makeSource } from "../src/registry.ts";
import { payload, ID } from "./fixtures.ts";
import type { Registry, Version, Source } from "../src/types.ts";
export const cases = [
  {
    id: "first-wording-precedes-selected-pair",
    registered: [false, true, true, true],
    results: [false, false, true, true],
    available: [0, 1, 2, 3],
    expectedFirst: 2,
    established: true,
  },
  {
    id: "results-wording-does-not-become-planned-outcome",
    registered: [false, false, false, true],
    results: [false, true, true, true],
    available: [0, 1, 2, 3],
    expectedFirst: 4,
    established: true,
  },
  {
    id: "wording-can-disappear-and-return",
    registered: [false, true, false, true],
    results: [false, false, false, true],
    available: [0, 1, 2, 3],
    expectedFirst: 2,
    established: true,
  },
  {
    id: "missing-intermediate-record-blocks-first-appearance",
    registered: [false, false, true, true],
    results: [false, false, true, true],
    available: [0, 3],
    expectedFirst: 4,
    established: false,
  },
];
export type ArchiveCase = {
  id: string;
  registered: Array<boolean | null>;
  results: Array<boolean | null>;
  available: number[];
  expectedFirst: number;
  established: boolean;
};
export class FrozenRegistry implements Registry {
  readonly data: ArchiveCase;
  constructor(data: ArchiveCase) {
    this.data = data;
  }
  records() {
    return this.data.available.map((version) => ({
      version,
      date: `2020-01-0${version + 1}`,
      payload: this.recordFor(version),
    }));
  }
  recordFor(version: number) {
    return {
      ...payload(),
      protocolSection: {
        ...payload().protocolSection,
        outcomesModule: {
          primaryOutcomes: [
            {
              measure: this.data.registered[version]
                ? "PFS rate at Month 6"
                : "PFS",
              timeFrame: this.data.registered[version]
                ? "Month 6"
                : "Up to 2 years",
            },
          ],
        },
      },
      ...(this.data.results[version]
        ? {
            resultsSection: {
              outcomeMeasuresModule: {
                outcomeMeasures: [{ title: "PFS rate at Month 6" }],
              },
            },
          }
        : {}),
    };
  }
  async current() {
    return makeSource(
      "current",
      ID,
      this.recordFor(3),
      `https://clinicaltrials.gov/api/v2/studies/${ID}`,
    );
  }
  async history() {
    return makeSource(
      "history-index",
      ID,
      {
        history: {
          changes: [0, 1, 2, 3].map((version) => ({
            version,
            date: `2020-01-0${version + 1}`,
          })),
        },
      },
      `https://clinicaltrials.gov/api/int/studies/${ID}?history=true`,
    );
  }
  retainedVersionIds() {
    return this.data.available;
  }
  async version(_id: string, v: Version): Promise<Source> {
    if (!this.data.available.includes(v.version))
      throw new Error("Frozen record unavailable");
    return makeSource(
      "historical",
      ID,
      this.recordFor(v.version),
      `https://clinicaltrials.gov/api/int/studies/${ID}/history/${v.version}`,
      v.version,
      v.date,
    );
  }
  async search() {
    return [];
  }
}
export const noPublicationLookup: typeof fetch = async () =>
  Response.json({ resultList: { result: [] } });
