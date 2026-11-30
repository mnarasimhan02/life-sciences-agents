// Fully synthetic engineering data. Never production evidence or clinical labels.
import { makeSource } from "../src/registry.ts";
import type { Registry, Source, Version } from "../src/types.ts";
export const ID = "NCT00000001";
export function payload(
  enrollment = 80,
  criteria = "Age >=18; exclude Hb <9; no prior treatment",
) {
  return {
    protocolSection: {
      identificationModule: {
        nctId: ID,
        briefTitle: "Synthetic engineering fixture",
      },
      statusModule: {
        overallStatus: "RECRUITING",
        startDateStruct: { date: "2020-01-01", type: "ACTUAL" },
        completionDateStruct: { date: "2024-01-01", type: "ESTIMATED" },
      },
      designModule: {
        enrollmentInfo: { count: enrollment, type: "ESTIMATED" },
      },
      eligibilityModule: {
        eligibilityCriteria: criteria,
        minimumAge: "18 Years",
        healthyVolunteers: false,
      },
      outcomesModule: {
        primaryOutcomes: [
          {
            measure: "Synthetic outcome",
            timeFrame: "24 weeks",
            description: "Synthetic assessment",
          },
        ],
      },
    },
  };
}
export function current(data: unknown = payload(100)): Source {
  return makeSource(
    "current",
    ID,
    data,
    `https://clinicaltrials.gov/api/v2/studies/${ID}`,
  );
}
export function historical(
  version: number,
  data: unknown = payload(version === 1 ? 80 : 100),
): Source {
  return makeSource(
    "historical",
    ID,
    { studyVersion: version, study: data },
    `https://clinicaltrials.gov/api/int/studies/${ID}/history/${version}`,
    version,
    version === 1 ? "2020-01-01" : "2021-01-01",
  );
}
export function fixtureRegistry(overrides: Partial<Registry> = {}): Registry {
  return {
    async current() {
      return current();
    },
    async history() {
      return makeSource(
        "history-index",
        ID,
        {
          changes: [
            { version: 1, date: "2020-01-01" },
            { version: 2, date: "2021-01-01" },
          ],
        },
        `https://clinicaltrials.gov/api/int/studies/${ID}?history=true`,
      );
    },
    async version(_id: string, v: Version) {
      return historical(v.version);
    },
    async search() {
      return [
        {
          nctId: ID,
          title: "Synthetic engineering fixture",
          url: `https://clinicaltrials.gov/study/${ID}`,
        },
      ];
    },
    ...overrides,
  };
}
