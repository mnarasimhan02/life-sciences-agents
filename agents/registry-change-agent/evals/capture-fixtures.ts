// Synthetic engineering capture fixtures; never production evidence.
import { ID, current } from "./fixtures.ts";
import type { CaptureBundle, PageCapture } from "../src/browser-capture.ts";
export function page(displayVersion: number, count = 80): PageCapture {
  return {
    nctId: ID,
    url: `https://clinicaltrials.gov/study/${ID}?tab=history&a=${displayVersion}`,
    capturedAt: "2026-11-01T12:00:00Z",
    identityText: `ClinicalTrials.gov ID ${ID}`,
    pageText: `Viewing V${displayVersion} (${displayVersion === 1 ? "2020-01-01" : "2021-01-01"})\nStudy Details\nOverall Status\nRecruiting\nStudy Start\n2020-01 [Estimated]\nPrimary Completion\n2022-01 [Estimated]\nStudy Completion\n2023-01 [Estimated]\nFirst Submitted\n2020-01-01\nStudy Design\nEnrollment\n${count} [Estimated]\nArms and Interventions\nOutcome Measures\nPrimary Outcome Measures\nSynthetic outcome\n[Time Frame: 24 weeks]\nSecondary Outcome Measures\nSynthetic secondary outcome\n[Time Frame: 52 weeks]\nEligibility\nMinimum Age\n18 Years\nMaximum Age\nSex\nAll\nGender-based Eligibility\nAccepts Healthy Volunteers\nNo\nCriteria\nAge >=18; exclude Hb <9; no prior therapy\nContacts/Locations\n`,
  };
}
export function bundle(): CaptureBundle {
  return {
    schemaVersion: 1,
    currentSha256: current().sha256,
    index: {
      nctId: ID,
      url: `https://clinicaltrials.gov/study/${ID}?tab=history`,
      capturedAt: "2026-11-01T12:00:00Z",
      identityText: ID,
      tableText: "Version Date submitted\n1\t2020-01-01\n2\t2021-01-01",
      rows: [
        { displayVersion: 1, date: "2020-01-01" },
        { displayVersion: 2, date: "2021-01-01" },
      ],
    },
    pages: [page(1), page(2, 100)],
  };
}
