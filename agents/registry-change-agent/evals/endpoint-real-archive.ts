// Genuine, frozen browser captures. No live source retrieval occurs in this benchmark.
import { readFile } from "node:fs/promises";
import {
  validateBundle,
  pagePayload,
  indexPayload,
  type CaptureBundle,
} from "../src/browser-capture.ts";
import { makeSource, parseVersions } from "../src/registry.ts";
import { readField } from "../src/compare.ts";
import { endpointEvidenceView } from "../src/endpoint-investigation.ts";
import type { Registry, Version, Source } from "../src/types.ts";
import type { ArchiveCase } from "./endpoint-archive.ts";
export async function realArchiveSubject() {
  const bundle = JSON.parse(
    await readFile(
      new URL("../evidence/history/NCT02142738.json", import.meta.url),
      "utf8",
    ),
  ) as CaptureBundle;
  validateBundle(bundle);
  const id = bundle.index.nctId;
  const versions = parseVersions(indexPayload(bundle.index));
  const sources = bundle.pages
    .map((page) => {
      const parsed = pagePayload(page);
      const v = versions.find((v) => v.version === parsed.studyVersion)!;
      const source = makeSource(
        "historical",
        id,
        parsed,
        page.url,
        v.version,
        v.date,
      );
      source.sourceFormat = "registry-page";
      source.retrievalMode = "browser-capture";
      source.boundCurrentSha256 = bundle.currentSha256;
      source.retrievedAt = page.capturedAt;
      return source;
    })
    .sort((a, b) => a.version! - b.version!);
  const registry: Registry = {
    async current() {
      return makeSource(
        "current",
        id,
        bundle.currentRecord!,
        `https://clinicaltrials.gov/api/v2/studies/${id}`,
      );
    },
    async history() {
      const source = makeSource(
        "history-index",
        id,
        indexPayload(bundle.index),
        bundle.index.url,
      );
      source.sourceFormat = "registry-page";
      source.retrievalMode = "browser-capture";
      source.boundCurrentSha256 = bundle.currentSha256;
      source.retrievedAt = bundle.index.capturedAt;
      return source;
    },
    retainedVersionIds() {
      return sources.map((source) => source.version!);
    },
    async version(studyId: string, v: Version) {
      if (studyId !== id) throw new Error("Study mismatch");
      const source = sources.find((source) => source.version === v.version);
      if (!source) throw new Error("Frozen version unavailable");
      return source;
    },
    async search() {
      return [];
    },
  };
  const flags: Array<boolean | null> = Array.from(
    { length: versions.length },
    () => null,
  );
  for (const source of sources) {
    const primary = readField(source, "outcomesModule.primaryOutcomes");
    flags[source.version!] = JSON.stringify(primary.value)
      .toLowerCase()
      .includes("month 6");
  }
  const first = sources.find((source) => flags[source.version!] === true)!;
  const data: ArchiveCase = {
    id: "real-keynote-incomplete-browser-archive",
    registered: flags,
    results: flags.map(() => null),
    available: sources.map((source) => source.version!),
    expectedFirst: first.version! + 1,
    established: false,
  };
  return {
    data,
    registry,
    nctId: id,
    fixtureType: "genuine-frozen-primary-source-captures",
    index: versions.map((v) => v.version),
    archive: sources.map(endpointEvidenceView),
  };
}
